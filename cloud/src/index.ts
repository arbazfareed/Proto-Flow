import { Hono } from "hono";
import { AiInteractionError, generateInteractionRule } from "./aiInteraction";
import {
  CodeExportInputError,
  generateReactCodeArchive,
  MAX_CODE_EXPORT_PROJECT_BYTES,
} from "./codeExport";
import { registerAccountAuthRoutes } from "./accountAuth";
import {
  activeAbuseFlag,
  enforceAbuseFlag,
  enforceRateLimit,
  hashWithSecret,
  recordAbuseFlag,
  verifyTurnstileToken,
} from "./abuse";
import { requireJwt, signJwt } from "./auth";
import { CollaborationRoom } from "./collaborationRoom";
import { registerAdminRoutes, runOperationalAlerts } from "./admin";
import type { AuthClaims, WorkerEnv } from "./env";
import { errorResponse } from "./errors";
import {
  buildSandboxedPreviewDocument,
  generatePreviewId,
  isPreviewBundle,
  MAX_PREVIEW_BUNDLE_BYTES,
  PREVIEW_EXPIRY_SECONDS,
  PREVIEW_ID_PATTERN,
  purgeExpiredPreviews,
  removePreviewObjects,
} from "./previews";

type AppEnvironment = { Bindings: WorkerEnv; Variables: { auth: AuthClaims } };

export const app = new Hono<AppEnvironment>();

app.use("*", async (context, next) => {
  const now = Math.floor(Date.now() / 1000);
  const resetAt = Math.floor(now / 3600) * 3600 + 3600;
  context.header("X-RateLimit-Limit", "1000");
  context.header("X-RateLimit-Remaining", "1000");
  context.header("X-RateLimit-Reset", String(resetAt));

  const origin = context.req.header("Origin");
  const allowedOrigins = [context.env.ALLOWED_ORIGINS, context.env.ADMIN_ALLOWED_ORIGINS]
    .filter(Boolean)
    .join(",")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (origin && !allowedOrigins.includes(origin)) {
    return errorResponse(
      context,
      403,
      "ORIGIN_NOT_ALLOWED",
      "This origin is not allowed to access the API.",
    );
  }

  if (origin) {
    context.header("Access-Control-Allow-Origin", origin);
    context.header("Vary", "Origin");
    context.header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    context.header(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, X-Turnstile-Token",
    );
    context.header("Access-Control-Allow-Credentials", "true");
    context.header(
      "Access-Control-Expose-Headers",
      "X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After",
    );
    context.header("Access-Control-Max-Age", "86400");
  }

  if (context.req.path.startsWith("/admin/")) {
    context.header("Cache-Control", "private, no-store, max-age=0");
    context.header("Vary", origin ? "Origin, Cookie" : "Cookie");
  }

  if (context.req.method === "OPTIONS") return context.body(null, 204);
  const clientIp = context.req.header("CF-Connecting-IP");
  if (clientIp && context.env.JWT_SECRET) {
    const ipHash = await hashWithSecret(`protoflow-wallet-ip:${clientIp}`, context.env.JWT_SECRET);
    const blocked = await enforceRateLimit(context, `ip:global:${ipHash}`, 1000, 60 * 60, "ip");
    if (blocked) return blocked;
  }
  await next();
});

app.onError((error, context) => {
  console.error("Unhandled Worker request error.", {
    message: error.message,
    path: context.req.path,
    method: context.req.method,
  });
  return errorResponse(context, 500, "INTERNAL_ERROR", "An unexpected server error occurred.");
});

export { CollaborationRoom };

app.notFound((context) =>
  errorResponse(context, 404, "NOT_FOUND", "The requested route does not exist."),
);

app.get("/health", (context) => context.json({ status: "ok" }));

function generateCollaborationId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function parseCollaborationProject(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "string") return null;
  const bytes = new TextEncoder().encode(value);
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_COLLABORATION_PROJECT_BYTES) return null;
  let project: unknown;
  try {
    project = JSON.parse(value);
  } catch {
    return null;
  }
  if (
    typeof project !== "object" ||
    project === null ||
    Array.isArray(project)
  ) {
    return null;
  }
  const projectRecord = project as Record<string, unknown>;
  if (
    typeof projectRecord.id !== "string" ||
    typeof projectRecord.name !== "string" ||
    !Array.isArray(projectRecord.screens) ||
    projectRecord.screens.length === 0 ||
    !Array.isArray(projectRecord.variables)
  ) return null;
  return projectRecord;
}

function getPreviewBaseUrl(requestUrl: string, configuredUrl?: string): string {
  const baseUrl = configuredUrl?.trim() || new URL(requestUrl).origin;
  const parsed = new URL(baseUrl);
  const localHttp = parsed.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (
    (parsed.protocol !== "https:" && !localHttp) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.pathname !== "/" && parsed.pathname !== "")
  ) {
    throw new Error("The public preview base URL is not a valid HTTPS origin.");
  }
  return parsed.origin;
}

app.get("/p/:id", async (context) => {
  const id = context.req.param("id");
  if (!PREVIEW_ID_PATTERN.test(id)) {
    return errorResponse(context, 404, "PREVIEW_NOT_FOUND", "This published preview does not exist.");
  }

  context.header("Cache-Control", "private, no-store, max-age=0");
  context.header("Referrer-Policy", "no-referrer");
  context.header("X-Content-Type-Options", "nosniff");
  context.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // B23: pictures and videos on an https:// address may load. Everything else stays shut: no network
  // requests from scripts (connect-src 'none'), no frames, forms or plug-ins, and the page is sandboxed
  // with no same-origin access. Viewers' browsers do contact the sites the author chose for media, and
  // Referrer-Policy: no-referrer keeps the link itself from being sent along.
  context.header(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: https:; media-src data: blob: https:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; sandbox allow-scripts",
  );

  try {
    const now = new Date().toISOString();
    const preview = await context.env.DB.prepare(
      `SELECT previews.id, previews.project_name, previews.object_key, previews.expires_at
       FROM published_previews AS previews
       JOIN accounts ON accounts.id = previews.account_id
       WHERE previews.id = ? AND accounts.merged_into IS NULL AND accounts.deleted_at IS NULL`,
    ).bind(id).first<{
      id: string;
      project_name: string;
      object_key: string;
      expires_at: string;
    }>();
    if (!preview) {
      return context.html("<!doctype html><title>Preview not found</title><h1>This preview is unavailable.</h1>", 404);
    }
    if (Date.parse(preview.expires_at) <= Date.parse(now)) {
      return context.html("<!doctype html><title>Preview expired</title><h1>This preview has expired.</h1>", 410);
    }

    const expectedKey = `previews/${id}/index.html`;
    if (preview.object_key !== expectedKey) {
      console.error("Published preview metadata has an unexpected object key.", { previewId: id });
      return context.html("<!doctype html><title>Preview unavailable</title><h1>This preview is unavailable.</h1>", 503);
    }
    const shortLink = await context.env.CACHE.get(`short:${id}`);
    if (shortLink !== expectedKey) {
      if (shortLink !== null) {
        console.error("Published preview short-link mapping is invalid.", { previewId: id });
        return context.html("<!doctype html><title>Preview unavailable</title><h1>This preview is unavailable.</h1>", 503);
      }
      await context.env.CACHE.put(`short:${id}`, expectedKey, {
        expirationTtl: PREVIEW_EXPIRY_SECONDS,
      });
    }
    const object = await context.env.ASSETS.get(expectedKey);
    if (!object) {
      return context.html("<!doctype html><title>Preview unavailable</title><h1>This preview is unavailable.</h1>", 404);
    }
    const viewResult = await context.env.DB.prepare(
      "UPDATE published_previews SET view_count = view_count + 1 WHERE id = ? AND expires_at > ?",
    ).bind(id, now).run();
    if (!viewResult.success || (viewResult.meta.changes ?? 0) !== 1) {
      return context.html("<!doctype html><title>Preview expired</title><h1>This preview has expired.</h1>", 410);
    }
    const bundle = await object.text();
    if (!isPreviewBundle(bundle)) {
      console.error("Published preview bundle failed storage validation.", { previewId: id });
      return context.html("<!doctype html><title>Preview unavailable</title><h1>This preview is unavailable.</h1>", 503);
    }
    return context.html(buildSandboxedPreviewDocument(bundle));
  } catch (error) {
    console.error("Published preview could not be served.", {
      previewId: id,
      message: error instanceof Error ? error.message : "Unknown preview storage error.",
    });
    return errorResponse(context, 503, "PREVIEW_UNAVAILABLE", "This preview is temporarily unavailable.");
  }
});

app.get("/previews", requireJwt, async (context) => {
  const accountId = context.get("auth").accountId;
  try {
    const now = new Date().toISOString();
    const result = await context.env.DB.prepare(
      `SELECT id, project_name, created_at, expires_at, size_bytes, view_count
       FROM published_previews
       WHERE account_id = ? AND expires_at > ?
       ORDER BY created_at DESC LIMIT 50`,
    ).bind(accountId, now).all<{
      id: string;
      project_name: string;
      created_at: string;
      expires_at: string;
      size_bytes: number;
      view_count: number;
    }>();
    const baseUrl = getPreviewBaseUrl(context.req.url, context.env.PREVIEW_PUBLIC_BASE_URL);
    return context.json({
      previews: result.results.map((preview) => ({
        id: preview.id,
        projectName: preview.project_name,
        url: `${baseUrl}/p/${preview.id}`,
        createdAt: preview.created_at,
        expiresAt: preview.expires_at,
        sizeBytes: preview.size_bytes,
        viewCount: preview.view_count,
      })),
    });
  } catch (error) {
    console.error("Published preview history could not be loaded.", {
      accountId,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(context, 503, "DATABASE_UNAVAILABLE", "Published previews could not be loaded.");
  }
});

app.delete("/previews/:id", requireJwt, async (context) => {
  const id = context.req.param("id");
  if (!PREVIEW_ID_PATTERN.test(id)) {
    return errorResponse(context, 404, "PREVIEW_NOT_FOUND", "This published preview does not exist.");
  }
  const accountId = context.get("auth").accountId;
  try {
    const preview = await context.env.DB.prepare(
      "SELECT object_key FROM published_previews WHERE id = ? AND account_id = ?",
    ).bind(id, accountId).first<{ object_key: string }>();
    if (!preview) {
      return errorResponse(context, 404, "PREVIEW_NOT_FOUND", "This published preview does not exist.");
    }
    if (preview.object_key !== `previews/${id}/index.html`) {
      throw new Error("The published preview object key is invalid.");
    }
    await removePreviewObjects(context.env, id, preview.object_key);
    const result = await context.env.DB.prepare(
      "DELETE FROM published_previews WHERE id = ? AND account_id = ?",
    ).bind(id, accountId).run();
    if (!result.success || (result.meta.changes ?? 0) !== 1) {
      throw new Error("The published preview metadata could not be removed.");
    }
    return context.json({ success: true });
  } catch (error) {
    console.error("Published preview could not be unpublished.", {
      accountId,
      previewId: id,
      message: error instanceof Error ? error.message : "Unknown preview storage error.",
    });
    return errorResponse(context, 503, "PREVIEW_UNAVAILABLE", "The preview could not be unpublished. Try again.");
  }
});

interface AnonymousRequest {
  deviceId: string;
  installId: string;
}

interface AccountRow {
  id: string;
  device_fingerprint: string;
  install_id: string | null;
  merged_into: string | null;
  deleted_at?: string | null;
}

interface WalletRow {
  balance: number;
  lifetime_granted: number;
  lifetime_spent: number;
}

interface LedgerRow {
  id: string;
  delta: number;
  reason: string;
  metadata_json: string;
  created_at: string;
}

interface WalletMeRow extends WalletRow {
  claimable: number;
  last_granted_at: string | null;
}

function safeLedgerMetadata(metadataJson: string): Record<string, number> {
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

class IdentityConflictError extends Error {}
class AccountDeletionPendingError extends Error {}

const STARTER_CREDITS = 50;
const DAILY_CREDITS = 20;
const MAX_WALLET_BALANCE = 100;
const MAX_CATCH_UP_CREDITS = 60;
const IP_ABUSE_IDENTITY_THRESHOLD = 5;
const DAILY_WINDOW_DAYS = 1;
const TOKEN_LIFETIME_SECONDS = 24 * 60 * 60;
const MAX_ACTION_BODY_BYTES = 64 * 1024;
const MAX_CODE_EXPORT_REQUEST_BYTES = 2 * MAX_CODE_EXPORT_PROJECT_BYTES + 64 * 1024;
const MAX_COLLABORATION_PROJECT_BYTES = 10 * 1024 * 1024;
const COLLABORATION_ID_PATTERN = /^[A-Za-z0-9_-]{24}$/;
const DEVICE_ID_PATTERN = /^[a-f\d]{64}$/i;
const INSTALL_ID_PATTERN =
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const UUID_PATTERN =
  /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const METERED_ACTION_COSTS = {
  ai_interaction_generator: 1,
  collaboration_session: 1,
  cloud_preview_publish: 2,
  react_tailwind_code_export: 3,
} as const;

type MeteredActionType = keyof typeof METERED_ACTION_COSTS;

interface MeteredActionRequest {
  type: MeteredActionType;
  payload: Record<string, unknown>;
}

interface StoredPreviewRow {
  id: string;
  object_key: string;
}

interface StoredCollaborationRow {
  id: string;
  object_key: string;
}

async function removeAccountCloudArtifacts(
  env: WorkerEnv,
  accountId: string | null,
  purgeBefore?: string,
): Promise<void> {
  const accountFilter = accountId ? "= ?" : `IN ${DELETED_ACCOUNT_IDS}`;
  const parameters = accountId ? [accountId] : [purgeBefore ?? ""];
  const [previews, sessions, versions] = await Promise.all([
    env.DB.prepare(
      `SELECT id, object_key FROM published_previews WHERE account_id ${accountFilter}`,
    ).bind(...parameters).all<StoredPreviewRow>(),
    env.DB.prepare(
      `SELECT id, object_key FROM collaboration_sessions WHERE account_id ${accountFilter}`,
    ).bind(...parameters).all<StoredCollaborationRow>(),
    env.DB.prepare(
      `SELECT versions.object_key
       FROM collaboration_versions AS versions
       JOIN collaboration_sessions AS sessions ON sessions.id = versions.session_id
       WHERE sessions.account_id ${accountFilter}`,
    ).bind(...parameters).all<{ object_key: string }>(),
  ]);
  if (!previews.success || !sessions.success || !versions.success) {
    throw new Error("Cloud content records could not be loaded for deletion.");
  }
  if (sessions.results.length > 0 && !env.COLLABORATION) {
    throw new Error("Collaboration storage is not configured for cloud data deletion.");
  }

  for (const preview of previews.results) {
    if (!PREVIEW_ID_PATTERN.test(preview.id) || preview.object_key !== `previews/${preview.id}/index.html`) {
      throw new Error("A cloud preview has an invalid storage key.");
    }
  }
  for (const session of sessions.results) {
    if (
      !COLLABORATION_ID_PATTERN.test(session.id) ||
      session.object_key !== `collaboration/${session.id}/initial.json`
    ) {
      throw new Error("A collaboration session has an invalid storage key.");
    }
  }
  const sessionIds = new Set(sessions.results.map((session) => session.id));
  for (const version of versions.results) {
    if (![...sessionIds].some((id) =>
      version.object_key.startsWith(`collaboration/${id}/versions/`) &&
      version.object_key.endsWith(".json") &&
      !version.object_key.includes(".."),
    )) {
      throw new Error("A collaboration checkpoint has an invalid storage key.");
    }
  }

  if (env.COLLABORATION) {
    for (const session of sessions.results) {
      const room = env.COLLABORATION.get(env.COLLABORATION.idFromName(session.id));
      const response = await room.fetch(new Request("https://collaboration.internal/erase", {
        method: "POST",
      }));
      if (!response.ok) {
        throw new Error(`Collaboration session ${session.id} could not be erased.`);
      }
    }
  }
  for (const preview of previews.results) {
    await env.ASSETS.delete(preview.object_key);
    await env.CACHE.delete(`short:${preview.id}`);
  }
  for (const session of sessions.results) {
    await env.ASSETS.delete(session.object_key);
  }
  for (const version of versions.results) {
    await env.ASSETS.delete(version.object_key);
  }

  const result = await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM collaboration_versions
       WHERE session_id IN (
         SELECT id FROM collaboration_sessions WHERE account_id ${accountFilter}
       )`,
    ).bind(...parameters),
    env.DB.prepare(
      `DELETE FROM collaboration_sessions WHERE account_id ${accountFilter}`,
    ).bind(...parameters),
    env.DB.prepare(
      `DELETE FROM published_previews WHERE account_id ${accountFilter}`,
    ).bind(...parameters),
  ]);
  if (result.some((statement) => !statement.success)) {
    throw new Error("Cloud content records could not be removed.");
  }
}

function isMeteredActionRequest(value: unknown): value is MeteredActionRequest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const request = value as Partial<MeteredActionRequest>;
  const keys = Object.keys(value);
  return (
    keys.length === 2 &&
    keys.includes("type") &&
    keys.includes("payload") &&
    typeof request.type === "string" &&
    Object.hasOwn(METERED_ACTION_COSTS, request.type) &&
    typeof request.payload === "object" &&
    request.payload !== null &&
    !Array.isArray(request.payload)
  );
}

function isAnonymousRequest(value: unknown): value is AnonymousRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Partial<AnonymousRequest>;
  return (
    typeof request.deviceId === "string" &&
    DEVICE_ID_PATTERN.test(request.deviceId) &&
    typeof request.installId === "string" &&
    INSTALL_ID_PATTERN.test(request.installId)
  );
}

async function provisionAnonymousWallet(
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

app.post("/auth/anonymous", async (context) => {
  const contentLength = Number(context.req.header("Content-Length") ?? 0);
  if (contentLength > 1024) {
    return errorResponse(context, 400, "BAD_REQUEST", "The request body is too large.");
  }

  let body: unknown;
  try {
    body = await context.req.json();
  } catch {
    return errorResponse(context, 400, "BAD_REQUEST", "A valid JSON request body is required.");
  }
  if (!isAnonymousRequest(body)) {
    return errorResponse(
      context,
      400,
      "BAD_REQUEST",
      "A SHA-256 deviceId and UUID installId are required.",
    );
  }

  const secret = context.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    return errorResponse(
      context,
      503,
      "SERVICE_NOT_CONFIGURED",
      "JWT authentication is not configured.",
    );
  }

  try {
    const deviceHash = await hashWithSecret(`protoflow-device:${body.deviceId.toLowerCase()}`, secret);
    const deviceLimit = await enforceRateLimit(
      context,
      `device:anonymous:${deviceHash}`,
      10,
      60 * 60,
      "device",
    );
    if (deviceLimit) return deviceLimit;

    const clientIp = context.req.header("CF-Connecting-IP");
    const ipHash = clientIp
      ? await hashWithSecret(`protoflow-wallet-ip:${clientIp}`, secret)
      : null;
    if (ipHash) {
      const ipLimit = await enforceRateLimit(context, `ip:anonymous:${ipHash}`, 100, 60 * 60, "ip");
      if (ipLimit) return ipLimit;
      const signups = await context.env.DB
        .prepare(
          "SELECT COUNT(*) AS count FROM abuse_signups WHERE ip_hash = ? AND created_at > ?",
        )
        .bind(ipHash, Math.floor(Date.now() / 1000) - 24 * 60 * 60)
        .first<{ count: number }>();
      if ((signups?.count ?? 0) >= 5) {
        await recordAbuseFlag(context, "ip", ipHash, null, "multiple_accounts_per_ip");
      }
      const ipFlag = await activeAbuseFlag(context, null, ipHash);
      if (ipFlag) {
        const challenge = await enforceAbuseFlag(context, null);
        if (challenge) return challenge;
      }
    }

    const { account, wallet } = await provisionAnonymousWallet(
      context.env.DB,
      body.deviceId,
      body.installId,
    );
    if (ipHash) {
      const now = Math.floor(Date.now() / 1000);
      await context.env.DB
        .prepare("INSERT OR IGNORE INTO abuse_signups (account_id, ip_hash, created_at) VALUES (?, ?, ?)")
        .bind(account.id, ipHash, now)
        .run();
      const signups = await context.env.DB
        .prepare(
          "SELECT COUNT(*) AS count FROM abuse_signups WHERE ip_hash = ? AND created_at > ?",
        )
        .bind(ipHash, now - 24 * 60 * 60)
        .first<{ count: number }>();
      if ((signups?.count ?? 0) >= 5) {
        await recordAbuseFlag(context, "ip", ipHash, account.id, "multiple_accounts_per_ip");
      }
    }
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = now + TOKEN_LIFETIME_SECONDS;
    const token = await signJwt(
      {
        accountId: account.id,
        deviceId: body.deviceId.toLowerCase(),
        iat: now,
        exp: expiresAt,
      },
      secret,
    );
    return context.json({
      accountId: account.id,
      token,
      tokenExpiresAt: new Date(expiresAt * 1000).toISOString(),
      balance: wallet.balance,
      lifetimeGranted: wallet.lifetime_granted,
      lifetimeSpent: wallet.lifetime_spent,
    });
  } catch (error) {
    if (error instanceof AccountDeletionPendingError) {
      return errorResponse(
        context,
        410,
        "ACCOUNT_DELETION_PENDING",
        "This wallet is scheduled for deletion. Reset the cloud identity to create a new wallet.",
      );
    }
    if (error instanceof IdentityConflictError) {
      return errorResponse(
        context,
        409,
        "IDENTITY_CONFLICT",
        "This device identity conflicts with an existing account. Contact support to recover access.",
      );
    }
    console.error("Anonymous wallet provisioning failed.", {
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(
      context,
      503,
      "DATABASE_UNAVAILABLE",
      "The wallet service is temporarily unavailable.",
    );
  }
});

async function loadWallet(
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

async function hashClientIp(ipAddress: string, secret: string): Promise<string> {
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

function nextClaimAt(lastGrantedAt: string | null): string | null {
  if (!lastGrantedAt) return null;
  return new Date(Date.parse(lastGrantedAt) + 24 * 60 * 60 * 1000).toISOString();
}

const LEDGER_REASONS = new Set([
  "starter_grant",
  "daily_refill",
  "sign_in_bonus",
  "account_merge_cap",
  "action:ai_generate",
  "action:cloud_publish",
  "action:code_export",
  "admin_adjust",
]);

function encodeLedgerCursor(entry: Pick<LedgerRow, "created_at" | "id">): string {
  const bytes = new TextEncoder().encode(JSON.stringify([entry.created_at, entry.id]));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decodeLedgerCursor(value: string): { createdAt: string; id: string } | null {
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

function serializeLedgerEntry(entry: LedgerRow) {
  const safeMetadata = safeLedgerMetadata(entry.metadata_json);
  return {
    id: entry.id,
    delta: entry.delta,
    reason: entry.reason,
    metadata: safeMetadata,
    createdAt: entry.created_at,
  };
}

app.get("/wallet/me", requireJwt, async (context) => {
  try {
    const now = new Date().toISOString();
    const { wallet, recentLedger } = await loadWallet(
      context.env.DB,
      context.get("auth").accountId,
      now,
    );
    const account = await context.env.DB
      .prepare("SELECT email FROM accounts WHERE id = ? AND merged_into IS NULL")
      .bind(context.get("auth").accountId)
      .first<{ email: string | null }>();
    return context.json({
      accountId: context.get("auth").accountId,
      email: account?.email ?? null,
      balance: wallet.balance,
      lifetimeGranted: wallet.lifetime_granted,
      lifetimeSpent: wallet.lifetime_spent,
      recentLedger,
      claimable: wallet.claimable === 1,
      nextClaimAt: nextClaimAt(wallet.last_granted_at),
      syncedAt: Date.now(),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "The requested wallet does not exist.") {
      return errorResponse(context, 404, "WALLET_NOT_FOUND", error.message);
    }
    console.error("Wallet read failed.", {
      accountId: context.get("auth").accountId,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(
      context,
      503,
      "DATABASE_UNAVAILABLE",
      "The wallet service is temporarily unavailable.",
    );
  }
});

app.get("/wallet/ledger", requireJwt, async (context) => {
  const rawLimit = context.req.query("limit") ?? "50";
  const limit = /^\d{1,3}$/.test(rawLimit) ? Number(rawLimit) : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    return errorResponse(context, 400, "BAD_REQUEST", "Ledger limit must be between 1 and 50.");
  }

  const reason = context.req.query("reason");
  if (reason && !LEDGER_REASONS.has(reason)) {
    return errorResponse(context, 400, "BAD_REQUEST", "The requested ledger reason is not supported.");
  }
  const cursorValue = context.req.query("cursor");
  const cursor = cursorValue ? decodeLedgerCursor(cursorValue) : null;
  if (cursorValue && !cursor) {
    return errorResponse(context, 400, "BAD_REQUEST", "The ledger cursor is invalid.");
  }

  const conditions = ["account_id = ?"];
  const parameters: (string | number)[] = [context.get("auth").accountId];
  if (reason) {
    conditions.push("reason = ?");
    parameters.push(reason);
  }
  if (cursor) {
    conditions.push("(created_at < ? OR (created_at = ? AND id < ?))");
    parameters.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }

  try {
    const result = await context.env.DB
      .prepare(
        `SELECT id, delta, reason, metadata_json, created_at
         FROM ledger
         WHERE ${conditions.join(" AND ")}
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
      )
      .bind(...parameters, limit + 1)
      .all<LedgerRow>();
    if (!result.success) throw new Error("Could not read wallet history.");
    const hasMore = result.results.length > limit;
    const rows = result.results.slice(0, limit);
    return context.json({
      entries: rows.map(serializeLedgerEntry),
      nextCursor: hasMore ? encodeLedgerCursor(rows[rows.length - 1]) : null,
    });
  } catch (error) {
    console.error("Wallet history read failed.", {
      accountId: context.get("auth").accountId,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(context, 503, "DATABASE_UNAVAILABLE", "Wallet history is temporarily unavailable.");
  }
});

app.get("/account/export", requireJwt, async (context) => {
  const accountId = context.get("auth").accountId;
  try {
    const account = await context.env.DB
      .prepare(
        `SELECT a.id, a.device_fingerprint, a.email, a.created_at,
                w.balance, w.lifetime_granted, w.lifetime_spent
         FROM accounts AS a
         JOIN wallets AS w ON w.account_id = a.id
         WHERE a.id = ? AND a.merged_into IS NULL AND a.deleted_at IS NULL`,
      )
      .bind(accountId)
      .first<{
        id: string;
        device_fingerprint: string;
        email: string | null;
        created_at: string;
        balance: number;
        lifetime_granted: number;
        lifetime_spent: number;
      }>();
    if (!account) {
      return errorResponse(context, 404, "WALLET_NOT_FOUND", "The requested wallet does not exist.");
    }

    const [ledger, previews, collaborations, checkpoints] = await Promise.all([
      context.env.DB
        .prepare(
          `SELECT id, delta, reason, metadata_json, created_at
           FROM ledger WHERE account_id = ?
           ORDER BY created_at DESC, id DESC`,
        )
        .bind(accountId)
        .all<LedgerRow>(),
      context.env.DB
        .prepare(
          `SELECT id, project_name, created_at, expires_at, size_bytes, view_count
           FROM published_previews WHERE account_id = ?
           ORDER BY created_at DESC, id DESC`,
        )
        .bind(accountId)
        .all<{
          id: string;
          project_name: string;
          created_at: string;
          expires_at: string;
          size_bytes: number;
          view_count: number;
        }>(),
      context.env.DB
        .prepare(
          `SELECT id, project_name, created_at, last_activity_at, expires_at, view_only, ended_at
           FROM collaboration_sessions WHERE account_id = ?
           ORDER BY created_at DESC, id DESC`,
        )
        .bind(accountId)
        .all<{
          id: string;
          project_name: string;
          created_at: string;
          last_activity_at: string;
          expires_at: string;
          view_only: number;
          ended_at: string | null;
        }>(),
      context.env.DB
        .prepare(
          `SELECT versions.session_id, versions.created_at, versions.size_bytes
           FROM collaboration_versions AS versions
           JOIN collaboration_sessions AS sessions ON sessions.id = versions.session_id
           WHERE sessions.account_id = ?
           ORDER BY versions.created_at DESC, versions.id DESC`,
        )
        .bind(accountId)
        .all<{ session_id: string; created_at: string; size_bytes: number }>(),
    ]);
    if (!ledger.success || !previews.success || !collaborations.success || !checkpoints.success) {
      throw new Error("Could not read all cloud account data.");
    }
    const checkpointsBySession = new Map<string, Array<{ createdAt: string; sizeBytes: number }>>();
    for (const checkpoint of checkpoints.results) {
      const records = checkpointsBySession.get(checkpoint.session_id) ?? [];
      records.push({ createdAt: checkpoint.created_at, sizeBytes: checkpoint.size_bytes });
      checkpointsBySession.set(checkpoint.session_id, records);
    }

    return context.json({
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      account: {
        id: account.id,
        deviceIdHash: account.device_fingerprint,
        email: account.email,
        createdAt: account.created_at,
      },
      wallet: {
        balance: account.balance,
        lifetimeGranted: account.lifetime_granted,
        lifetimeSpent: account.lifetime_spent,
      },
      ledger: ledger.results.map(serializeLedgerEntry),
      cloudData: {
        publishedPreviews: previews.results.map((preview) => ({
          id: preview.id,
          projectName: preview.project_name,
          createdAt: preview.created_at,
          expiresAt: preview.expires_at,
          sizeBytes: preview.size_bytes,
          viewCount: preview.view_count,
        })),
        collaborations: collaborations.results.map((session) => ({
          id: session.id,
          projectName: session.project_name,
          createdAt: session.created_at,
          lastActivityAt: session.last_activity_at,
          expiresAt: session.expires_at,
          viewOnly: session.view_only === 1,
          endedAt: session.ended_at,
          checkpoints: checkpointsBySession.get(session.id) ?? [],
        })),
      },
    });
  } catch (error) {
    console.error("Wallet data export failed.", {
      accountId,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(context, 503, "DATABASE_UNAVAILABLE", "The data export is temporarily unavailable.");
  }
});

app.delete("/account/data", requireJwt, async (context) => {
  const contentLength = Number(context.req.header("Content-Length") ?? 0);
  if (contentLength > 1024) {
    return errorResponse(context, 400, "BAD_REQUEST", "The confirmation request is invalid.");
  }
  let body: unknown;
  try {
    const rawBody = await context.req.text();
    if (new TextEncoder().encode(rawBody).byteLength > 1024) {
      return errorResponse(context, 400, "BAD_REQUEST", "The confirmation request is invalid.");
    }
    body = JSON.parse(rawBody);
  } catch {
    return errorResponse(context, 400, "BAD_REQUEST", "Type DELETE to confirm cloud data deletion.");
  }
  if (
    typeof body !== "object" || body === null || Array.isArray(body) ||
    !("confirmation" in body) || body.confirmation !== "DELETE"
  ) {
    return errorResponse(context, 400, "CONFIRMATION_REQUIRED", "Type DELETE to confirm cloud data deletion.");
  }

  const deletedAt = new Date().toISOString();
  const accountId = context.get("auth").accountId;
  try {
    const deleted = await context.env.DB
      .prepare(
        `UPDATE accounts
         SET deleted_at = ?, email = NULL, google_sub = NULL
         WHERE id = ? AND merged_into IS NULL AND deleted_at IS NULL
         RETURNING id`,
      )
      .bind(deletedAt, accountId)
      .first<{ id: string }>();
    if (!deleted) {
      return errorResponse(context, 404, "WALLET_NOT_FOUND", "The requested wallet does not exist.");
    }
    let cloudContentRemoved = false;
    try {
      await removeAccountCloudArtifacts(context.env, accountId);
      cloudContentRemoved = true;
    } catch (cleanupError) {
      console.error("Cloud account content cleanup is pending.", {
        accountId,
        message: cleanupError instanceof Error ? cleanupError.message : "Unknown cloud cleanup error.",
      });
    }
    return context.json({
      deleted: true,
      deletedAt,
      purgeAfter: new Date(Date.parse(deletedAt) + 30 * 24 * 60 * 60 * 1000).toISOString(),
      cloudContentRemoved,
    });
  } catch (error) {
    console.error("Cloud wallet deletion request failed.", {
      accountId: context.get("auth").accountId,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(context, 503, "DATABASE_UNAVAILABLE", "Cloud data deletion is temporarily unavailable.");
  }
});

app.post("/wallet/claim-daily", requireJwt, async (context) => {
  const accountId = context.get("auth").accountId;
  const now = new Date().toISOString();
  const grantId = crypto.randomUUID();
  const clientIp = context.req.header("CF-Connecting-IP");
  const ipHash = clientIp
    ? await hashClientIp(clientIp, context.env.JWT_SECRET ?? "")
    : null;

  try {
    let suspiciousIp = false;
    if (ipHash) {
      await context.env.DB.batch([
        context.env.DB
          .prepare("DELETE FROM wallet_ip_activity WHERE julianday(last_seen_at) < julianday(?) - 30")
          .bind(now),
        context.env.DB
          .prepare("DELETE FROM daily_ip_grants WHERE julianday(granted_at) < julianday(?) - 30")
          .bind(now),
        context.env.DB
          .prepare(
            `INSERT INTO wallet_ip_activity (ip_hash, account_id, last_seen_at)
             VALUES (?, ?, ?)
             ON CONFLICT (ip_hash, account_id)
             DO UPDATE SET last_seen_at = excluded.last_seen_at`,
          )
          .bind(ipHash, accountId, now),
      ]);
      const activity = await context.env.DB
        .prepare(
          `SELECT COUNT(*) AS identity_count
           FROM wallet_ip_activity
           WHERE ip_hash = ? AND julianday(last_seen_at) > julianday(?) - ?`,
        )
        .bind(ipHash, now, DAILY_WINDOW_DAYS)
        .first<{ identity_count: number }>();
      suspiciousIp = (activity?.identity_count ?? 0) >= IP_ABUSE_IDENTITY_THRESHOLD;
    }

    if (suspiciousIp && context.env.TURNSTILE_SECRET_KEY) {
      const turnstileToken = context.req.header("X-Turnstile-Token");
      if (!turnstileToken) {
        return context.json(
          {
            error: {
              code: "TURNSTILE_REQUIRED",
              message: "Complete the anti-abuse verification before claiming a daily refill.",
            },
          },
          403,
        );
      }
      try {
        if (!(await verifyTurnstileToken(
          turnstileToken,
          context.env.TURNSTILE_SECRET_KEY,
          clientIp,
        ))) {
          return errorResponse(
            context,
            403,
            "TURNSTILE_INVALID",
            "The anti-abuse verification could not be confirmed.",
          );
        }
      } catch (error) {
        console.error("Turnstile verification failed.", {
          message: error instanceof Error ? error.message : "Unknown verification error.",
        });
        return errorResponse(
          context,
          503,
          "TURNSTILE_UNAVAILABLE",
          "Anti-abuse verification is temporarily unavailable.",
        );
      }
    }

    const results = await context.env.DB.batch([
      context.env.DB
        .prepare(
          `INSERT OR IGNORE INTO daily_grants (account_id, granted_at, amount)
           SELECT ?, ?, MIN(
             ? * CASE
               WHEN latest.last_granted_at IS NULL THEN 1
               ELSE MIN(?, MAX(1, CAST(julianday(?) - julianday(latest.last_granted_at) AS INTEGER)))
             END,
             ? - wallets.balance
           )
           FROM wallets
           LEFT JOIN (
             SELECT MAX(granted_at) AS last_granted_at
             FROM daily_grants
             WHERE account_id = ?
           ) AS latest ON 1 = 1
           WHERE wallets.account_id = ?
             AND wallets.balance < ?
             AND NOT EXISTS (
               SELECT 1 FROM daily_grants
               WHERE account_id = ? AND julianday(granted_at) > julianday(?) - ?
             )
             AND (
               ? IS NULL
               OR (
                 (SELECT COUNT(*) FROM wallet_ip_activity
                  WHERE ip_hash = ? AND julianday(last_seen_at) > julianday(?) - ?) < ?
                 OR (
                   NOT EXISTS (
                     SELECT 1 FROM daily_ip_grants
                     WHERE ip_hash = ? AND julianday(granted_at) > julianday(?) - ?
                   )
                   AND NOT EXISTS (
                     SELECT 1
                     FROM daily_grants AS ip_daily_grants
                     JOIN wallet_ip_activity AS activity
                       ON activity.account_id = ip_daily_grants.account_id
                     WHERE activity.ip_hash = ?
                       AND julianday(activity.last_seen_at) > julianday(?) - ?
                       AND julianday(ip_daily_grants.granted_at) > julianday(?) - ?
                   )
                 )
               )
             )`,
        )
        .bind(
          accountId,
          now,
          DAILY_CREDITS,
          MAX_CATCH_UP_CREDITS / DAILY_CREDITS,
          now,
          MAX_WALLET_BALANCE,
          accountId,
          accountId,
          MAX_WALLET_BALANCE,
          accountId,
          now,
          DAILY_WINDOW_DAYS,
          ipHash,
          ipHash,
          now,
          DAILY_WINDOW_DAYS,
          IP_ABUSE_IDENTITY_THRESHOLD,
          ipHash,
          now,
          DAILY_WINDOW_DAYS,
          ipHash,
          now,
          DAILY_WINDOW_DAYS,
          now,
          DAILY_WINDOW_DAYS,
        ),
      context.env.DB
        .prepare(
          `UPDATE wallets
           SET balance = balance + (
                 SELECT amount FROM daily_grants WHERE account_id = ? AND granted_at = ?
               ),
               lifetime_granted = lifetime_granted + (
                 SELECT amount FROM daily_grants WHERE account_id = ? AND granted_at = ?
               ),
               updated_at = ?
           WHERE account_id = ?
             AND changes() = 1
             AND EXISTS (
               SELECT 1 FROM daily_grants WHERE account_id = ? AND granted_at = ?
             )`,
        )
        .bind(accountId, now, accountId, now, now, accountId, accountId, now),
      context.env.DB
        .prepare(
          `INSERT INTO ledger (id, account_id, delta, reason, metadata_json, created_at)
           SELECT ?, ?, amount, 'daily_refill', '{}', ?
           FROM daily_grants
           WHERE account_id = ? AND granted_at = ? AND changes() = 1`,
        )
        .bind(grantId, accountId, now, accountId, now),
      ...(ipHash
        ? [
            context.env.DB
              .prepare(
                `INSERT INTO daily_ip_grants (ip_hash, account_id, granted_at)
                 SELECT ?, ?, ?
                 WHERE changes() = 1
                   AND (SELECT COUNT(*) FROM wallet_ip_activity
                        WHERE ip_hash = ? AND julianday(last_seen_at) > julianday(?) - ?) >= ?
                 ON CONFLICT (ip_hash) DO UPDATE SET
                   account_id = excluded.account_id,
                   granted_at = excluded.granted_at`,
              )
              .bind(
                ipHash,
                accountId,
                now,
                ipHash,
                now,
                DAILY_WINDOW_DAYS,
                IP_ABUSE_IDENTITY_THRESHOLD,
              ),
          ]
        : []),
    ]);
    if (results.some((result) => !result.success)) {
      throw new Error("The daily grant transaction did not complete.");
    }

    const { wallet, recentLedger } = await loadWallet(context.env.DB, accountId, now);
    const grant = recentLedger.find((entry) => entry.id === grantId);
    const accountNextClaimAt = nextClaimAt(wallet.last_granted_at);
    if (!grant) {
      const hasRecentAccountGrant =
        accountNextClaimAt !== null && Date.parse(accountNextClaimAt) > Date.parse(now);
      const isWalletFull = wallet.balance >= MAX_WALLET_BALANCE;
      let ipNextClaimAt: string | null = null;
      if (ipHash && !hasRecentAccountGrant && !isWalletFull) {
        const ipGrant = await context.env.DB
          .prepare(
            `SELECT MAX(ip_daily_grants.granted_at) AS last_granted_at
             FROM daily_grants AS ip_daily_grants
             JOIN wallet_ip_activity AS activity
               ON activity.account_id = ip_daily_grants.account_id
             WHERE activity.ip_hash = ?
               AND julianday(activity.last_seen_at) > julianday(?) - ?
               AND julianday(ip_daily_grants.granted_at) > julianday(?) - ?`,
          )
          .bind(ipHash, now, DAILY_WINDOW_DAYS, now, DAILY_WINDOW_DAYS)
          .first<{ last_granted_at: string | null }>();
        ipNextClaimAt = nextClaimAt(ipGrant?.last_granted_at ?? null);
      }
      const ipLimited =
        ipNextClaimAt !== null && Date.parse(ipNextClaimAt) > Date.parse(now);
      const code = hasRecentAccountGrant
        ? "DAILY_ALREADY_CLAIMED"
        : isWalletFull
          ? "WALLET_FULL"
          : ipLimited
            ? "DAILY_IP_LIMIT"
            : "DAILY_ALREADY_CLAIMED";
      const message =
        code === "WALLET_FULL"
          ? "Your wallet is at the daily refill balance cap."
          : code === "DAILY_IP_LIMIT"
            ? "A daily refill was already claimed from this network. Try again after the cooldown."
            : "A daily refill was already claimed recently.";
      return context.json(
        {
          error: { code, message },
          nextClaimAt: hasRecentAccountGrant ? accountNextClaimAt : ipNextClaimAt ?? accountNextClaimAt,
          balance: wallet.balance,
        },
        409,
      );
    }
    return context.json({
      accountId,
      claimed: true,
      granted: grant.delta,
      balance: wallet.balance,
      lifetimeGranted: wallet.lifetime_granted,
      lifetimeSpent: wallet.lifetime_spent,
      recentLedger,
      claimable: wallet.claimable === 1,
      nextClaimAt: nextClaimAt(wallet.last_granted_at),
      syncedAt: Date.now(),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "The requested wallet does not exist.") {
      return errorResponse(context, 404, "WALLET_NOT_FOUND", error.message);
    }
    console.error("Daily wallet claim failed.", {
      accountId,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(
      context,
      503,
      "DATABASE_UNAVAILABLE",
      "The wallet service is temporarily unavailable.",
    );
  }
});

app.post("/action/run", requireJwt, async (context) => {
  const contentLength = Number(context.req.header("Content-Length") ?? 0);
  if (contentLength > MAX_CODE_EXPORT_REQUEST_BYTES) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "The action payload is too large.");
  }

  let rawBody: string;
  try {
    rawBody = await context.req.text();
  } catch {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "A valid JSON request body is required.");
  }
  const requestSize = new TextEncoder().encode(rawBody).byteLength;
  if (requestSize > MAX_CODE_EXPORT_REQUEST_BYTES) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "The action payload is too large.");
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "A valid JSON request body is required.");
  }
  if (!isMeteredActionRequest(body)) {
    return errorResponse(
      context,
      400,
      "INVALID_PAYLOAD",
      "Provide a supported action type and an object payload. Costs are determined by the server.",
    );
  }
  if (
    body.type !== "cloud_preview_publish" &&
    body.type !== "collaboration_session" &&
    body.type !== "react_tailwind_code_export" &&
    requestSize > MAX_ACTION_BODY_BYTES
  ) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "The action payload is too large.");
  }

  const accountId = context.get("auth").accountId;
  const deviceId = context.get("auth").deviceId;
  const cost = METERED_ACTION_COSTS[body.type];
  let uploadedPreview: { id: string; objectKey: string } | null = null;
  let publishCharged = false;
  try {
    const actionLimit =
      body.type === "ai_interaction_generator"
        ? 30
        : body.type === "collaboration_session"
          ? 5
          : 10;
    const actionWindowSeconds =
      body.type === "collaboration_session"
        ? 24 * 60 * 60
        : body.type === "cloud_preview_publish" || body.type === "react_tailwind_code_export"
        ? 60 * 60
        : 60;
    const deviceHash = await hashWithSecret(`protoflow-device:${deviceId}`, context.env.JWT_SECRET!);
    const deviceLimit = await enforceRateLimit(
      context,
      `device:action:${body.type}:${deviceHash}`,
      actionLimit,
      actionWindowSeconds,
      "device",
    );
    if (deviceLimit) return deviceLimit;

    const clientIp = context.req.header("CF-Connecting-IP");
    if (clientIp) {
      const ipHash = await hashWithSecret(
        `protoflow-wallet-ip:${clientIp}`,
        context.env.JWT_SECRET!,
      );
      const ipLimit = await enforceRateLimit(
        context,
        `ip:action:${body.type}:${ipHash}`,
        500,
        60 * 60,
        "ip",
      );
      if (ipLimit) return ipLimit;
    }

    if (body.type === "ai_interaction_generator" && typeof body.payload.prompt === "string") {
      const promptHash = await hashWithSecret(
        `${accountId}:${JSON.stringify(body.payload.prompt)}`,
        context.env.JWT_SECRET!,
      );
      const repeatedPrompt = await enforceRateLimit(
        context,
        `prompt:${promptHash}`,
        20,
        60,
        accountId,
      );
      if (repeatedPrompt) {
        await recordAbuseFlag(context, "account", accountId, accountId, "repeated_identical_ai_prompt");
        return repeatedPrompt;
      }
    }

    const recentSpend = await context.env.DB
      .prepare(
        `SELECT COALESCE(SUM(-delta), 0) AS spent
         FROM ledger
         WHERE account_id = ? AND delta < 0
           AND julianday(created_at) > julianday(?) - (1.0 / 24)`,
      )
      .bind(accountId, new Date().toISOString())
      .first<{ spent: number }>();
    if ((recentSpend?.spent ?? 0) >= 100) {
      await recordAbuseFlag(context, "account", accountId, accountId, "rapid_credit_drain");
      const abuseResponse = await enforceAbuseFlag(context, accountId);
      if (abuseResponse) return abuseResponse;
    }

    const wallet = await context.env.DB
      .prepare("SELECT balance FROM wallets WHERE account_id = ?")
      .bind(accountId)
      .first<{ balance: number }>();
    if (!wallet) {
      return errorResponse(context, 404, "WALLET_NOT_FOUND", "The requested wallet does not exist.");
    }
    if (wallet.balance < cost) {
      return context.json(
        {
          error: {
            code: "INSUFFICIENT_BALANCE",
            message: `This action requires ${cost} credit${cost === 1 ? "" : "s"}.`,
          },
          balance: wallet.balance,
          required: cost,
        },
        402,
      );
    }

    if (body.type === "collaboration_session") {
      const { projectJson, projectName, viewOnly } = body.payload;
      const project = parseCollaborationProject(projectJson);
      if (
        Object.keys(body.payload).length !== 3 ||
        !Object.hasOwn(body.payload, "projectJson") ||
        !Object.hasOwn(body.payload, "projectName") ||
        !Object.hasOwn(body.payload, "viewOnly") ||
        typeof projectJson !== "string" ||
        !project ||
        typeof projectName !== "string" ||
        !projectName.trim() ||
        projectName.trim().length > 120 ||
        typeof viewOnly !== "boolean"
      ) {
        return errorResponse(
          context,
          400,
          "INVALID_PAYLOAD",
          "Provide a valid project under 10 MiB, a project name, and a view-only setting.",
        );
      }
      const sessionId = generateCollaborationId();
      const objectKey = `collaboration/${sessionId}/initial.json`;
      const createdAt = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
      const projectBytes = new TextEncoder().encode(projectJson).byteLength;
      const metadata = JSON.stringify({
        projectBytes,
        viewOnly,
      });
      let sessionCharged = false;
      try {
        await context.env.ASSETS.put(objectKey, projectJson, {
          httpMetadata: { contentType: "application/json" },
        });
        const ledgerId = crypto.randomUUID();
        const results = await context.env.DB.batch([
          context.env.DB.prepare(
            `UPDATE wallets
             SET balance = balance - ?, lifetime_spent = lifetime_spent + ?, updated_at = ?
             WHERE account_id = ? AND balance >= ?`,
          ).bind(cost, cost, createdAt, accountId, cost),
          context.env.DB.prepare(
            `INSERT INTO collaboration_sessions
               (id, account_id, project_name, object_key, created_at, last_activity_at, expires_at, view_only)
             SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`,
          ).bind(
            sessionId,
            accountId,
            projectName.trim(),
            objectKey,
            createdAt,
            createdAt,
            expiresAt,
            viewOnly ? 1 : 0,
          ),
          context.env.DB.prepare(
            `INSERT INTO ledger (id, account_id, delta, reason, metadata_json, created_at)
             SELECT ?, ?, -?, 'action:collaboration', ?, ? WHERE changes() = 1`,
          ).bind(ledgerId, accountId, cost, metadata, createdAt),
          context.env.DB.prepare(
            `INSERT INTO usage_events (id, account_id, event_type, metadata_json)
             SELECT ?, ?, 'collaboration_session', ? WHERE changes() = 1`,
          ).bind(crypto.randomUUID(), accountId, metadata),
        ]);
        if (results.some((result) => !result.success)) {
          throw new Error("The collaboration session charge transaction did not complete.");
        }
        if (results[0]?.meta?.changes !== 1) {
          await context.env.ASSETS.delete(objectKey);
          const latestWallet = await context.env.DB.prepare(
            "SELECT balance FROM wallets WHERE account_id = ?",
          ).bind(accountId).first<{ balance: number }>();
          return context.json(
            {
              error: {
                code: "INSUFFICIENT_BALANCE",
                message: "Your wallet balance changed before this session started. No credits were deducted.",
              },
              balance: latestWallet?.balance ?? 0,
              required: cost,
            },
            402,
          );
        }
        sessionCharged = true;
        const { wallet: updatedWallet, recentLedger } = await loadWallet(
          context.env.DB,
          accountId,
          createdAt,
        );
        return context.json({
          success: true,
          type: body.type,
          result: {
            id: sessionId,
            projectName: projectName.trim(),
            createdAt,
            expiresAt,
            viewOnly,
          },
          wallet: {
            accountId,
            email: null,
            balance: updatedWallet.balance,
            lifetimeGranted: updatedWallet.lifetime_granted,
            lifetimeSpent: updatedWallet.lifetime_spent,
            recentLedger,
            claimable: updatedWallet.claimable === 1,
            nextClaimAt: nextClaimAt(updatedWallet.last_granted_at),
            syncedAt: Date.now(),
          },
        });
      } catch (error) {
        if (!sessionCharged) {
          try {
            await context.env.ASSETS.delete(objectKey);
          } catch (cleanupError) {
            console.error("Could not remove an uncharged collaboration project.", {
              sessionId,
              message: cleanupError instanceof Error ? cleanupError.message : "Unknown storage error.",
            });
          }
        }
        console.error("Collaboration session creation failed.", {
          accountId,
          sessionId,
          charged: sessionCharged,
          message: error instanceof Error ? error.message : "Unknown collaboration storage error.",
        });
        return errorResponse(
          context,
          503,
          "COLLABORATION_UNAVAILABLE",
          sessionCharged
            ? "The session started, but its response could not be completed. Refresh your wallet and sessions."
            : "The collaboration service is temporarily unavailable. No credits were deducted.",
        );
      }
    }

    if (body.type === "cloud_preview_publish") {
      const { bundle, projectName } = body.payload;
      const payloadKeys = Object.keys(body.payload);
      if (
        payloadKeys.length !== 2 ||
        !payloadKeys.includes("bundle") ||
        !payloadKeys.includes("projectName") ||
        typeof projectName !== "string" ||
        !projectName.trim() ||
        projectName.trim().length > 120 ||
        !isPreviewBundle(bundle)
      ) {
        return errorResponse(
          context,
          400,
          "INVALID_PAYLOAD",
          `Provide a project name and standalone HTML bundle no larger than ${MAX_PREVIEW_BUNDLE_BYTES} bytes.`,
        );
      }
      let baseUrl: string;
      try {
        baseUrl = getPreviewBaseUrl(context.req.url, context.env.PREVIEW_PUBLIC_BASE_URL);
      } catch {
        return errorResponse(context, 503, "PREVIEW_NOT_CONFIGURED", "Public preview hosting is not configured.");
      }

      const projectNameValue = projectName.trim();
      const sizeBytes = new TextEncoder().encode(bundle).byteLength;
      let previewId = "";
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generatePreviewId();
        const existing = await context.env.DB.prepare(
          "SELECT id FROM published_previews WHERE id = ?",
        ).bind(candidate).first<{ id: string }>();
        if (!existing) {
          previewId = candidate;
          break;
        }
      }
      if (!previewId) {
        throw new Error("A unique preview ID could not be generated.");
      }
      const objectKey = `previews/${previewId}/index.html`;
      const now = new Date();
      const createdAt = now.toISOString();
      const expiresAt = new Date(now.getTime() + PREVIEW_EXPIRY_SECONDS * 1000).toISOString();
      const usageMetadata = JSON.stringify({ assetBytes: sizeBytes });
      uploadedPreview = { id: previewId, objectKey };

      try {
        await context.env.ASSETS.put(objectKey, bundle, {
          httpMetadata: {
            contentType: "text/html; charset=utf-8",
            cacheControl: "private, no-store, max-age=0",
          },
        });
        await context.env.CACHE.put(`short:${previewId}`, objectKey, {
          expirationTtl: PREVIEW_EXPIRY_SECONDS,
        });
        const ledgerId = crypto.randomUUID();
        const chargeResults = await context.env.DB.batch([
          context.env.DB.prepare(
            `UPDATE wallets
             SET balance = balance - ?, lifetime_spent = lifetime_spent + ?, updated_at = ?
             WHERE account_id = ? AND balance >= ?`,
          ).bind(cost, cost, createdAt, accountId, cost),
          context.env.DB.prepare(
            `INSERT INTO published_previews
               (id, account_id, project_name, object_key, created_at, expires_at, size_bytes)
             SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`,
          ).bind(previewId, accountId, projectNameValue, objectKey, createdAt, expiresAt, sizeBytes),
          context.env.DB.prepare(
            `INSERT INTO ledger (id, account_id, delta, reason, metadata_json, created_at)
             SELECT ?, ?, -?, 'action:cloud_publish', ?, ? WHERE changes() = 1`,
          ).bind(ledgerId, accountId, cost, usageMetadata, createdAt),
          context.env.DB.prepare(
            `INSERT INTO usage_events (id, account_id, event_type, metadata_json)
             SELECT ?, ?, 'cloud_publish', ? WHERE changes() = 1`,
          ).bind(crypto.randomUUID(), accountId, usageMetadata),
        ]);
        if (chargeResults.some((result) => !result.success)) {
          throw new Error("The published preview charge transaction did not complete.");
        }
        if (chargeResults[0]?.meta?.changes !== 1) {
          await removePreviewObjects(context.env, previewId, objectKey);
          uploadedPreview = null;
          const latestWallet = await context.env.DB.prepare(
            "SELECT balance FROM wallets WHERE account_id = ?",
          ).bind(accountId).first<{ balance: number }>();
          return context.json(
            {
              error: {
                code: "INSUFFICIENT_BALANCE",
                message: "Your wallet balance changed before this action completed. No credits were deducted.",
              },
              balance: latestWallet?.balance ?? 0,
              required: cost,
            },
            402,
          );
        }
        publishCharged = true;

        const { wallet: updatedWallet, recentLedger } = await loadWallet(
          context.env.DB,
          accountId,
          createdAt,
        );
        return context.json({
          success: true,
          type: body.type,
          result: {
            id: previewId,
            projectName: projectNameValue,
            url: `${baseUrl}/p/${previewId}`,
            createdAt,
            expiresAt,
            sizeBytes,
            viewCount: 0,
          },
          wallet: {
            accountId,
            email: null,
            balance: updatedWallet.balance,
            lifetimeGranted: updatedWallet.lifetime_granted,
            lifetimeSpent: updatedWallet.lifetime_spent,
            recentLedger,
            claimable: updatedWallet.claimable === 1,
            nextClaimAt: nextClaimAt(updatedWallet.last_granted_at),
            syncedAt: Date.now(),
          },
        });
      } catch (error) {
        if (!publishCharged && uploadedPreview) {
          const failedPreview = uploadedPreview;
          try {
            await removePreviewObjects(context.env, failedPreview.id, failedPreview.objectKey);
            uploadedPreview = null;
          } catch (cleanupError) {
            console.error("Failed preview upload cleanup after publish failure.", {
              previewId: failedPreview.id,
              message: cleanupError instanceof Error ? cleanupError.message : "Unknown cleanup error.",
            });
          }
        }
        console.error("Cloud preview publishing failed.", {
          accountId,
          previewId,
          message: error instanceof Error ? error.message : "Unknown preview publish error.",
        });
        return errorResponse(
          context,
          503,
          "PREVIEW_PUBLISH_FAILED",
          publishCharged
            ? "The preview was published and charged, but its response could not be completed. Refresh your wallet and preview history."
            : "The preview could not be published. No credits were deducted.",
        );
      }
    }

    if (body.type === "react_tailwind_code_export") {
      const payload = body.payload;
      if (
        Object.keys(payload).length !== 2 ||
        !Object.hasOwn(payload, "projectJson") ||
        !Object.hasOwn(payload, "options") ||
        typeof payload.projectJson !== "string"
      ) {
        return errorResponse(context, 400, "INVALID_PAYLOAD", "Provide an encoded ProtoFlow project and export settings.");
      }
      let archive: Awaited<ReturnType<typeof generateReactCodeArchive>>;
      try {
        archive = await generateReactCodeArchive(payload.projectJson, payload.options);
      } catch (error) {
        if (error instanceof CodeExportInputError) {
          return errorResponse(context, 400, "INVALID_PAYLOAD", error.message);
        }
        throw error;
      }
      const chargedAt = new Date().toISOString();
      const ledgerId = crypto.randomUUID();
      const usageMetadata = JSON.stringify({
        archiveBytes: archive.sizeBytes,
        projectBytes: Math.floor((payload.projectJson.length * 3) / 4),
      });
      const chargeResults = await context.env.DB.batch([
        context.env.DB.prepare(
          `UPDATE wallets
           SET balance = balance - ?, lifetime_spent = lifetime_spent + ?, updated_at = ?
           WHERE account_id = ? AND balance >= ?`,
        ).bind(cost, cost, chargedAt, accountId, cost),
        context.env.DB.prepare(
          `INSERT INTO ledger (id, account_id, delta, reason, metadata_json, created_at)
           SELECT ?, ?, -?, 'action:code_export', ?, ? WHERE changes() = 1`,
        ).bind(ledgerId, accountId, cost, usageMetadata, chargedAt),
        context.env.DB.prepare(
          `INSERT INTO usage_events (id, account_id, event_type, metadata_json)
           SELECT ?, ?, 'code_export', ? WHERE changes() = 1`,
        ).bind(crypto.randomUUID(), accountId, usageMetadata),
      ]);
      if (chargeResults.some((result) => !result.success)) {
        throw new Error("The code export charge transaction did not complete.");
      }
      if (chargeResults[0]?.meta?.changes !== 1) {
        const latestWallet = await context.env.DB.prepare(
          "SELECT balance FROM wallets WHERE account_id = ?",
        ).bind(accountId).first<{ balance: number }>();
        return context.json(
          {
            error: {
              code: "INSUFFICIENT_BALANCE",
              message: "Your wallet balance changed before this export completed. No credits were deducted.",
            },
            balance: latestWallet?.balance ?? 0,
            required: cost,
          },
          402,
        );
      }
      const { wallet: updatedWallet, recentLedger } = await loadWallet(
        context.env.DB,
        accountId,
        chargedAt,
      );
      return context.json({
        success: true,
        type: body.type,
        result: archive,
        wallet: {
          accountId,
          email: null,
          balance: updatedWallet.balance,
          lifetimeGranted: updatedWallet.lifetime_granted,
          lifetimeSpent: updatedWallet.lifetime_spent,
          recentLedger,
          claimable: updatedWallet.claimable === 1,
          nextClaimAt: nextClaimAt(updatedWallet.last_granted_at),
          syncedAt: Date.now(),
        },
      });
    }

    if (body.type !== "ai_interaction_generator") {
      return errorResponse(
        context,
        501,
        "ACTION_NOT_IMPLEMENTED",
        "This cloud action is not available yet. No credits were deducted.",
      );
    }

    let generated: Awaited<ReturnType<typeof generateInteractionRule>>;
    try {
      generated = await generateInteractionRule(context.env, body.payload);
    } catch (error) {
      if (error instanceof AiInteractionError) {
        if (error.code === "PROMPT_REJECTED") {
          console.warn("Rejected a suspected AI prompt injection.", {
            accountId,
            reason: "instruction_override",
          });
          return errorResponse(context, 400, "PROMPT_REJECTED", error.message);
        }
        if (error.code === "INVALID_PAYLOAD") {
          return errorResponse(context, 400, "INVALID_PAYLOAD", error.message);
        }
        if (error.code === "INVALID_RESPONSE") {
          return errorResponse(context, 502, "AI_RESPONSE_INVALID", error.message);
        }
        return errorResponse(context, 503, "AI_PROVIDER_UNAVAILABLE", error.message);
      }
      throw error;
    }

    const chargedAt = new Date().toISOString();
    const ledgerId = crypto.randomUUID();
    const usageMetadata = JSON.stringify({
      inputTokens: generated.inputTokens,
      outputTokens: generated.outputTokens,
    });
    const chargeResults = await context.env.DB.batch([
      context.env.DB.prepare(
        `UPDATE wallets
         SET balance = balance - ?, lifetime_spent = lifetime_spent + ?, updated_at = ?
         WHERE account_id = ? AND balance >= ?`,
      ).bind(cost, cost, chargedAt, accountId, cost),
      context.env.DB.prepare(
        `INSERT INTO ledger (id, account_id, delta, reason, metadata_json, created_at)
         SELECT ?, ?, -?, 'action:ai_generate', ?, ? WHERE changes() = 1`,
      ).bind(ledgerId, accountId, cost, usageMetadata, chargedAt),
      context.env.DB.prepare(
        `INSERT INTO usage_events (id, account_id, event_type, metadata_json)
         SELECT ?, ?, 'ai_generate', ? WHERE changes() = 1`,
      ).bind(crypto.randomUUID(), accountId, usageMetadata),
    ]);
    if (chargeResults.some((result) => !result.success)) {
      throw new Error("The AI action charge transaction did not complete.");
    }
    if (chargeResults[0]?.meta?.changes !== 1) {
      const latestWallet = await context.env.DB
        .prepare("SELECT balance FROM wallets WHERE account_id = ?")
        .bind(accountId)
        .first<{ balance: number }>();
      return context.json(
        {
          error: {
            code: "INSUFFICIENT_BALANCE",
            message: "Your wallet balance changed before this action completed. No credits were deducted.",
          },
          balance: latestWallet?.balance ?? 0,
          required: cost,
        },
        402,
      );
    }

    const now = new Date().toISOString();
    const { wallet: updatedWallet, recentLedger } = await loadWallet(context.env.DB, accountId, now);
    return context.json({
      success: true,
      type: body.type,
      result: generated.rule,
      wallet: {
        accountId,
        email: null,
        balance: updatedWallet.balance,
        lifetimeGranted: updatedWallet.lifetime_granted,
        lifetimeSpent: updatedWallet.lifetime_spent,
        recentLedger,
        claimable: updatedWallet.claimable === 1,
        nextClaimAt: nextClaimAt(updatedWallet.last_granted_at),
        syncedAt: Date.now(),
      },
    });
  } catch (error) {
    console.error("Metered action dispatch failed.", {
      accountId,
      actionType: body.type,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(
      context,
      503,
      "DATABASE_UNAVAILABLE",
      "The wallet service is temporarily unavailable.",
    );
  }
});

interface CollaborationTicket {
  sessionId: string;
  accountId: string;
  displayName: string;
}

function randomTicket(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

app.post("/collaboration/:id/connect-ticket", requireJwt, async (context) => {
  const sessionId = context.req.param("id");
  if (!COLLABORATION_ID_PATTERN.test(sessionId)) {
    return errorResponse(context, 404, "SESSION_NOT_FOUND", "This collaboration session does not exist.");
  }
  let body: unknown;
  try {
    body = await context.req.json();
  } catch {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "A display name is required.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "Choose a display name up to 40 characters.");
  }
  const ticketBody = body as Record<string, unknown>;
  if (
    Object.keys(body).length !== 1 ||
    typeof ticketBody.displayName !== "string" ||
    !ticketBody.displayName.trim() ||
    ticketBody.displayName.trim().length > 40
  ) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "Choose a display name up to 40 characters.");
  }
  const accountId = context.get("auth").accountId;
  const deviceHash = await hashWithSecret(
    `protoflow-device:${context.get("auth").deviceId}`,
    context.env.JWT_SECRET!,
  );
  const rateLimit = await enforceRateLimit(
    context,
    `device:collaboration-join:${deviceHash}`,
    60,
    60,
    "device",
  );
  if (rateLimit) return rateLimit;
  try {
    const session = await context.env.DB.prepare(
      `SELECT account_id, ended_at, expires_at
       FROM collaboration_sessions
       JOIN accounts AS owner ON owner.id = collaboration_sessions.account_id
       WHERE collaboration_sessions.id = ?
         AND owner.merged_into IS NULL AND owner.deleted_at IS NULL`,
    ).bind(sessionId).first<{
      account_id: string;
      ended_at: string | null;
      expires_at: string;
    }>();
    if (!session || session.ended_at || Date.parse(session.expires_at) <= Date.now()) {
      return errorResponse(context, 410, "SESSION_ENDED", "This collaboration session has ended.");
    }
    const ticket = randomTicket();
    const key = `collaboration-ticket:${await hashWithSecret(ticket, context.env.JWT_SECRET!)}`;
    const value: CollaborationTicket = {
      sessionId,
      accountId,
      displayName: ticketBody.displayName.trim(),
    };
    await context.env.CACHE.put(key, JSON.stringify(value), { expirationTtl: 60 });
    return context.json({ ticket, expiresIn: 60 });
  } catch (error) {
    console.error("Could not create a collaboration connection ticket.", {
      sessionId,
      message: error instanceof Error ? error.message : "Unknown ticket error.",
    });
    return errorResponse(context, 503, "COLLABORATION_UNAVAILABLE", "Could not join this session. Please try again.");
  }
});

app.get("/collaboration/:id/socket", async (context) => {
  const sessionId = context.req.param("id");
  const ticket = context.req.query("ticket");
  if (
    !COLLABORATION_ID_PATTERN.test(sessionId) ||
    !ticket ||
    ticket.length > 100 ||
    context.req.header("Upgrade")?.toLowerCase() !== "websocket"
  ) {
    return errorResponse(context, 400, "INVALID_CONNECTION", "A valid collaboration WebSocket ticket is required.");
  }
  const secret = context.env.JWT_SECRET;
  if (!secret || !context.env.COLLABORATION) {
    return errorResponse(context, 503, "SERVICE_NOT_CONFIGURED", "Collaboration is not configured.");
  }
  try {
    const ticketKey = `collaboration-ticket:${await hashWithSecret(ticket, secret)}`;
    const serialized = await context.env.CACHE.get(ticketKey);
    await context.env.CACHE.delete(ticketKey);
    if (!serialized) {
      return errorResponse(context, 401, "INVALID_TICKET", "This collaboration link expired. Rejoin from the editor.");
    }
    const claims = JSON.parse(serialized) as CollaborationTicket;
    if (claims.sessionId !== sessionId) {
      return errorResponse(context, 401, "INVALID_TICKET", "This collaboration ticket is invalid.");
    }
    const session = await context.env.DB.prepare(
      `SELECT account_id, object_key, view_only, ended_at, expires_at
       FROM collaboration_sessions
       JOIN accounts AS owner ON owner.id = collaboration_sessions.account_id
       WHERE collaboration_sessions.id = ?
         AND owner.merged_into IS NULL AND owner.deleted_at IS NULL`,
    ).bind(sessionId).first<{
      account_id: string;
      object_key: string;
      view_only: number;
      ended_at: string | null;
      expires_at: string;
    }>();
    if (!session || session.ended_at || Date.parse(session.expires_at) <= Date.now()) {
      return errorResponse(context, 410, "SESSION_ENDED", "This collaboration session has ended.");
    }
    const account = await context.env.DB.prepare(
      "SELECT id FROM accounts WHERE id = ? AND merged_into IS NULL AND deleted_at IS NULL",
    ).bind(claims.accountId).first<{ id: string }>();
    if (!account) return errorResponse(context, 401, "INVALID_TICKET", "The collaboration account is no longer active.");

    const role = claims.accountId === session.account_id
      ? "host"
      : session.view_only === 1 ? "viewer" : "editor";
    const displayName = claims.displayName.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 40);
    const stub = context.env.COLLABORATION.get(context.env.COLLABORATION.idFromName(sessionId));
    const headers = new Headers({
      Upgrade: "websocket",
      "X-Collab-Room": sessionId,
      "X-Collab-Object-Key": session.object_key,
      "X-Collab-Account": claims.accountId,
      "X-Collab-Role": role,
      "X-Collab-Name": displayName || "Designer",
    });
    return await stub.fetch(new Request("https://collaboration.internal/connect", {
      method: "GET",
      headers,
    }));
  } catch (error) {
    console.error("Could not open a collaboration WebSocket.", {
      sessionId,
      message: error instanceof Error ? error.message : "Unknown connection error.",
    });
    return errorResponse(context, 503, "COLLABORATION_UNAVAILABLE", "The collaboration service could not connect.");
  }
});

app.post("/collaboration/:id/permissions", requireJwt, async (context) => {
  const sessionId = context.req.param("id");
  if (!COLLABORATION_ID_PATTERN.test(sessionId)) {
    return errorResponse(context, 404, "SESSION_NOT_FOUND", "This collaboration session does not exist.");
  }
  const accountId = context.get("auth").accountId;
  let body: unknown;
  try {
    body = await context.req.json();
  } catch {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "Provide a valid view-only setting.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "Provide a valid view-only setting.");
  }
  const permissionsBody = body as Record<string, unknown>;
  if (
    Object.keys(body).length !== 1 ||
    typeof permissionsBody.viewOnly !== "boolean"
  ) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "Provide a valid view-only setting.");
  }
  try {
    const session = await context.env.DB.prepare(
      "SELECT account_id, ended_at FROM collaboration_sessions WHERE id = ?",
    ).bind(sessionId).first<{ account_id: string; ended_at: string | null }>();
    if (!session || session.ended_at) {
      return errorResponse(context, 410, "SESSION_ENDED", "This collaboration session has ended.");
    }
    if (session.account_id !== accountId) {
      return errorResponse(context, 403, "HOST_REQUIRED", "Only the session host can change participant permissions.");
    }
    const viewOnly = permissionsBody.viewOnly as boolean;
    const result = await context.env.DB.prepare(
      "UPDATE collaboration_sessions SET view_only = ? WHERE id = ? AND ended_at IS NULL",
    ).bind(viewOnly ? 1 : 0, sessionId).run();
    if (!result.success) throw new Error("The session permissions could not be saved.");
    if (!context.env.COLLABORATION) {
      return errorResponse(context, 503, "COLLABORATION_UNAVAILABLE", "The collaboration service is not configured.");
    }
    const stub = context.env.COLLABORATION.get(context.env.COLLABORATION.idFromName(sessionId));
    const response = await stub.fetch(new Request("https://collaboration.internal/permissions", {
      method: "POST",
      headers: { "X-Collab-Role": "host", "Content-Type": "application/json" },
      body: JSON.stringify({ viewOnly }),
    }));
    if (!response.ok) throw new Error("The collaboration room could not update permissions.");
    return context.json({ viewOnly });
  } catch (error) {
    console.error("Could not update collaboration permissions.", {
      sessionId,
      message: error instanceof Error ? error.message : "Unknown permission error.",
    });
    return errorResponse(context, 503, "COLLABORATION_UNAVAILABLE", "The session permissions could not be updated.");
  }
});

app.post("/collaboration/:id/end", requireJwt, async (context) => {
  const sessionId = context.req.param("id");
  if (!COLLABORATION_ID_PATTERN.test(sessionId)) {
    return errorResponse(context, 404, "SESSION_NOT_FOUND", "This collaboration session does not exist.");
  }
  try {
    const session = await context.env.DB.prepare(
      "SELECT account_id, ended_at FROM collaboration_sessions WHERE id = ?",
    ).bind(sessionId).first<{ account_id: string; ended_at: string | null }>();
    if (!session) return errorResponse(context, 404, "SESSION_NOT_FOUND", "This collaboration session does not exist.");
    if (session.account_id !== context.get("auth").accountId) {
      return errorResponse(context, 403, "HOST_REQUIRED", "Only the session host can end this collaboration.");
    }
    if (!session.ended_at) {
      if (!context.env.COLLABORATION) {
        return errorResponse(context, 503, "COLLABORATION_UNAVAILABLE", "The collaboration service is not configured.");
      }
      const stub = context.env.COLLABORATION.get(context.env.COLLABORATION.idFromName(sessionId));
      const response = await stub.fetch(new Request("https://collaboration.internal/end", { method: "POST" }));
      if (!response.ok) throw new Error("The collaboration room could not be closed.");
    }
    return context.json({ ended: true });
  } catch (error) {
    console.error("Could not end collaboration session.", {
      sessionId,
      message: error instanceof Error ? error.message : "Unknown session error.",
    });
    return errorResponse(context, 503, "COLLABORATION_UNAVAILABLE", "The collaboration session could not be ended.");
  }
});

app.post("/action/feedback", requireJwt, async (context) => {
  let body: unknown;
  try {
    body = await context.req.json();
  } catch {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "A valid JSON feedback body is required.");
  }
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).length !== 2 ||
    !("ruleId" in body) ||
    !("feedback" in body) ||
    typeof body.ruleId !== "string" ||
    !UUID_PATTERN.test(body.ruleId) ||
    (body.feedback !== "positive" && body.feedback !== "negative")
  ) {
    return errorResponse(context, 400, "INVALID_PAYLOAD", "Provide a valid interaction rule ID and feedback vote.");
  }

  const accountId = context.get("auth").accountId;
  const deviceHash = await hashWithSecret(
    `protoflow-device:${context.get("auth").deviceId}`,
    context.env.JWT_SECRET!,
  );
  const rateLimit = await enforceRateLimit(
    context,
    `device:action-feedback:${deviceHash}`,
    30,
    60,
    "device",
  );
  if (rateLimit) return rateLimit;

  try {
    const result = await context.env.DB.prepare(
      `INSERT INTO ai_interaction_feedback (id, account_id, rule_id, feedback)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (account_id, rule_id) DO UPDATE SET
         feedback = excluded.feedback,
         created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    ).bind(crypto.randomUUID(), accountId, body.ruleId, body.feedback).run();
    if (!result.success) throw new Error("The AI interaction feedback could not be saved.");
    return context.json({ success: true });
  } catch (error) {
    console.error("AI interaction feedback could not be recorded.", {
      accountId,
      message: error instanceof Error ? error.message : "Unknown database error.",
    });
    return errorResponse(context, 503, "DATABASE_UNAVAILABLE", "Feedback could not be saved. Please try again.");
  }
});

registerAccountAuthRoutes(app);

registerAdminRoutes(app);

async function sendAbuseDigest(env: WorkerEnv): Promise<void> {
  if (!env.ABUSE_DIGEST_EMAIL || !env.RESEND_API_KEY || !env.AUTH_EMAIL_FROM) return;
  try {
    const since = Math.floor(Date.now() / 1000) - 7 * 24 * 60 * 60;
    const result = await env.DB
      .prepare(
        `SELECT scope, reason, mode, COUNT(*) AS count
         FROM abuse_flags
         WHERE flagged_at >= ?
         GROUP BY scope, reason, mode
         ORDER BY count DESC, reason`,
      )
      .bind(since)
      .all<{ scope: string; reason: string; mode: string; count: number }>();
    if (!result.success) throw new Error("Could not read the weekly abuse summary.");
    const summary = result.results.length
      ? result.results.map(({ scope, reason, mode, count }) =>
          `${count} ${scope} flag(s): ${reason} (${mode})`,
        ).join("\n")
      : "No abuse flags were recorded during this period.";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.AUTH_EMAIL_FROM,
        to: [env.ABUSE_DIGEST_EMAIL],
        subject: "ProtoFlow weekly abuse-prevention digest",
        text: `Abuse-prevention summary for the last 7 days:\n\n${summary}`,
      }),
    });
    if (!response.ok) {
      throw new Error(`The abuse digest email service returned ${response.status}.`);
    }
    console.info("Weekly abuse digest sent.", { recipientConfigured: true, groups: result.results.length });
  } catch (error) {
    console.error("Weekly abuse digest delivery failed.", {
      message: error instanceof Error ? error.message : "Unknown digest error.",
    });
  }
}

const DELETED_ACCOUNT_IDS = `(
  WITH RECURSIVE deleted_accounts(id) AS (
    SELECT id FROM accounts WHERE deleted_at <= ?
    UNION
    SELECT child.id
    FROM accounts AS child
    JOIN deleted_accounts AS deleted ON child.merged_into = deleted.id
  )
  SELECT id FROM deleted_accounts
)`;

export async function runScheduledTasks(env: WorkerEnv): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const purgeBefore = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const deletedAccountsBefore = new Date().toISOString();
  try {
    await removeAccountCloudArtifacts(env, null, deletedAccountsBefore);
    const results = await env.DB.batch([
      env.DB
        .prepare("DELETE FROM abuse_signups WHERE created_at < ?")
        .bind(now - 30 * 24 * 60 * 60),
      env.DB
        .prepare("DELETE FROM abuse_flags WHERE flagged_at < ?")
        .bind(now - 90 * 24 * 60 * 60),
      env.DB
        .prepare(`DELETE FROM auth_magic_links WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM auth_oauth_states WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM auth_oauth_tickets WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM abuse_signups WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM abuse_flags WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM wallet_ip_activity WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM daily_ip_grants WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM daily_grants WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(
          `DELETE FROM collaboration_versions
           WHERE session_id IN (
             SELECT id FROM collaboration_sessions
             WHERE account_id IN ${DELETED_ACCOUNT_IDS}
           )`,
        )
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM collaboration_sessions WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM published_previews WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM ai_interaction_feedback WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM usage_events WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM wallets WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(`DELETE FROM ledger WHERE account_id IN ${DELETED_ACCOUNT_IDS}`)
        .bind(purgeBefore),
      env.DB
        .prepare(
          `DELETE FROM accounts WHERE id IN ${DELETED_ACCOUNT_IDS}`,
        )
        .bind(purgeBefore),
    ]);
    if (results.some((result) => !result.success)) {
      throw new Error("Scheduled data-retention cleanup did not complete.");
    }
  } catch (error) {
    console.error("Scheduled data-retention cleanup failed.", {
      message: error instanceof Error ? error.message : "Unknown cleanup error.",
    });
  }
  if (new Date().getUTCDay() === 1) await sendAbuseDigest(env);
}

async function endInactiveCollaborationSessions(env: WorkerEnv): Promise<number> {
  const collaboration = env.COLLABORATION;
  if (!collaboration) return 0;
  const cutoff = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
  const sessions = await env.DB.prepare(
    "SELECT id FROM collaboration_sessions WHERE ended_at IS NULL AND last_activity_at <= ? LIMIT 100",
  ).bind(cutoff).all<{ id: string }>();
  if (!sessions.success) throw new Error("Could not find inactive collaboration sessions.");
  let ended = 0;
  for (const { id } of sessions.results) {
    try {
      const room = collaboration.get(collaboration.idFromName(id));
      const response = await room.fetch(new Request("https://collaboration.internal/end", {
        method: "POST",
      }));
      if (!response.ok) throw new Error(`Session finalization returned ${response.status}.`);
      ended += 1;
    } catch (error) {
      console.error("Could not automatically end an inactive collaboration session.", {
        sessionId: id,
        message: error instanceof Error ? error.message : "Unknown cleanup error.",
      });
    }
  }
  return ended;
}

export default {
  fetch: (request: Request, env: WorkerEnv, executionContext: ExecutionContext) =>
    app.fetch(request, env, executionContext),
  scheduled: (event: ScheduledController, env: WorkerEnv, executionContext: ExecutionContext) => {
    const previewCleanup = purgeExpiredPreviews(env, new Date().toISOString()).catch((error: unknown) => {
      console.error("Scheduled cloud preview cleanup failed.", {
        message: error instanceof Error ? error.message : "Unknown preview cleanup error.",
      });
    });
    const collaborationCleanup = endInactiveCollaborationSessions(env).catch((error: unknown) => {
      console.error("Scheduled collaboration cleanup failed.", {
        message: error instanceof Error ? error.message : "Unknown cleanup error.",
      });
    });
    executionContext.waitUntil(Promise.all([
      previewCleanup,
      collaborationCleanup,
      event.cron === "0 * * * *" ? runOperationalAlerts(env) : runScheduledTasks(env),
    ]).then(() => undefined));
  },
};
