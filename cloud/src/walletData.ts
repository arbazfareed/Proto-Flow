/** Wallet and ledger database helpers used by the wallet, account and action routes. */
import { DAILY_WINDOW_DAYS, MAX_WALLET_BALANCE, STARTER_CREDITS } from "./limits";

export interface AccountRow {
  id: string;
  device_fingerprint: string;
  install_id: string | null;
  merged_into: string | null;
  deleted_at?: string | null;
}

export interface WalletRow {
  balance: number;
  lifetime_granted: number;
  lifetime_spent: number;
}

export interface LedgerRow {
  id: string;
  delta: number;
  reason: string;
  metadata_json: string;
  created_at: string;
}

export interface WalletMeRow extends WalletRow {
  claimable: number;
  last_granted_at: string | null;
}

export function safeLedgerMetadata(metadataJson: string): Record<string, number> {
  let metadata: unknown;
  try {
    metadata = JSON.parse(metadataJson);
  } catch {
    throw new Error("A wallet ledger entry contains invalid metadata.");
  }
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
    throw new Error("A wallet ledger entry contains invalid metadata.");
  }
  const safeMetadata: Record<string, number> = {};
  for (const [key, value] of Object.entries(metadata as Record<string, unknown>)) {
    if (
      ["inputTokens", "promptTokens", "completionTokens", "outputTokens", "assetCount"].includes(key) &&
      typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ) {
      safeMetadata[key] = value;
    }
  }
  return safeMetadata;
}

export class IdentityConflictError extends Error {}

export class AccountDeletionPendingError extends Error {}

export async function provisionAnonymousWallet(
  database: D1Database,
  deviceId: string,
  installId: string,
): Promise<{ account: AccountRow; wallet: WalletRow }> {
  const normalizedDeviceId = deviceId.toLowerCase();
  const normalizedInstallId = installId.toLowerCase();
  await database
    .prepare(
      `INSERT OR IGNORE INTO accounts (id, device_fingerprint, install_id)
       VALUES (?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), normalizedDeviceId, normalizedInstallId)
    .run();

  const matchingAccounts = await database
    .prepare(
      `SELECT id, device_fingerprint, install_id, merged_into, deleted_at
       FROM accounts
       WHERE device_fingerprint = ? OR install_id = ?
       LIMIT 2`,
    )
    .bind(normalizedDeviceId, normalizedInstallId)
    .all<AccountRow>();

  if (!matchingAccounts.success || matchingAccounts.results.length === 0) {
    throw new Error("The anonymous account could not be read after provisioning.");
  }
  if (matchingAccounts.results.length > 1) throw new IdentityConflictError();

  let account = matchingAccounts.results[0];
  for (let depth = 0; account.merged_into && depth < 8; depth += 1) {
    const resolved = await database
      .prepare("SELECT id, device_fingerprint, install_id, merged_into, deleted_at FROM accounts WHERE id = ?")
      .bind(account.merged_into)
      .first<AccountRow>();
    if (!resolved) throw new Error("The merged wallet account could not be resolved.");
    account = resolved;
  }
  if (account.merged_into) throw new Error("The wallet account merge chain is invalid.");
  if (account.deleted_at) throw new AccountDeletionPendingError();
  if (
    account.install_id === normalizedInstallId &&
    account.device_fingerprint !== normalizedDeviceId
  ) {
    await database
      .prepare("UPDATE accounts SET device_fingerprint = ? WHERE id = ?")
      .bind(normalizedDeviceId, account.id)
      .run();
    account.device_fingerprint = normalizedDeviceId;
  } else if (account.install_id === null) {
    await database
      .prepare("UPDATE accounts SET install_id = ? WHERE id = ? AND install_id IS NULL")
      .bind(normalizedInstallId, account.id)
      .run();
    account.install_id = normalizedInstallId;
  }

  await database
    .prepare("UPDATE accounts SET last_seen_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), account.id)
    .run();

  await database.batch([
    database
      .prepare(
        `INSERT OR IGNORE INTO wallets (account_id, balance, lifetime_granted)
         VALUES (?, ?, ?)`,
      )
      .bind(account.id, STARTER_CREDITS, STARTER_CREDITS),
    database
      .prepare(
        `INSERT INTO ledger (id, account_id, delta, reason)
         SELECT ?, ?, ?, 'starter_grant'
         WHERE changes() = 1`,
      )
      .bind(crypto.randomUUID(), account.id, STARTER_CREDITS),
  ]);

  const wallet = await database
    .prepare(
      `SELECT balance, lifetime_granted, lifetime_spent
       FROM wallets
       WHERE account_id = ?`,
    )
    .bind(account.id)
    .first<WalletRow>();
  if (!wallet) throw new Error("The anonymous wallet could not be loaded.");

  return { account, wallet };
}

export async function loadWallet(
  database: D1Database,
  accountId: string,
  now: string,
): Promise<{ wallet: WalletMeRow; recentLedger: LedgerRow[] }> {
  const wallet = await database
    .prepare(
      `SELECT balance, lifetime_granted, lifetime_spent,
         (SELECT MAX(granted_at) FROM daily_grants WHERE account_id = ?) AS last_granted_at,
         CASE
           WHEN balance < ? AND NOT EXISTS (
             SELECT 1 FROM daily_grants
             WHERE account_id = ? AND julianday(granted_at) > julianday(?) - ?
           ) THEN 1
           ELSE 0
         END AS claimable
       FROM wallets
       WHERE account_id = ?`,
    )
    .bind(accountId, MAX_WALLET_BALANCE, accountId, now, DAILY_WINDOW_DAYS, accountId)
    .first<WalletMeRow>();
  if (!wallet) throw new Error("The requested wallet does not exist.");

  const ledgerResult = await database
    .prepare(
      `SELECT id, delta, reason, metadata_json, created_at
       FROM ledger
       WHERE account_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 20`,
    )
    .bind(accountId)
    .all<LedgerRow>();
  if (!ledgerResult.success) throw new Error("Could not read wallet ledger entries.");

  return {
    wallet,
    recentLedger: ledgerResult.results.map((entry) => ({
      ...entry,
      metadata_json: JSON.stringify(safeLedgerMetadata(entry.metadata_json)),
    })),
  };
}

export async function hashClientIp(ipAddress: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`protoflow-wallet-ip:${ipAddress}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function nextClaimAt(lastGrantedAt: string | null): string | null {
  if (!lastGrantedAt) return null;
  return new Date(Date.parse(lastGrantedAt) + 24 * 60 * 60 * 1000).toISOString();
}

export function encodeLedgerCursor(entry: Pick<LedgerRow, "created_at" | "id">): string {
  const bytes = new TextEncoder().encode(JSON.stringify([entry.created_at, entry.id]));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeLedgerCursor(value: string): { createdAt: string; id: string } | null {
  if (!/^[A-Za-z\d_-]{1,256}$/.test(value)) return null;
  try {
    const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const decoded = JSON.parse(new TextDecoder().decode(
      Uint8Array.from(binary, (character) => character.charCodeAt(0)),
    )) as unknown;
    if (
      !Array.isArray(decoded) ||
      decoded.length !== 2 ||
      typeof decoded[0] !== "string" ||
      !Number.isFinite(Date.parse(decoded[0])) ||
      typeof decoded[1] !== "string" ||
      decoded[1].length < 1 ||
      decoded[1].length > 128
    ) return null;
    return { createdAt: decoded[0], id: decoded[1] };
  } catch {
    return null;
  }
}

export function serializeLedgerEntry(entry: LedgerRow) {
  const safeMetadata = safeLedgerMetadata(entry.metadata_json);
  return {
    id: entry.id,
    delta: entry.delta,
    reason: entry.reason,
    metadata: safeMetadata,
    createdAt: entry.created_at,
  };
}
