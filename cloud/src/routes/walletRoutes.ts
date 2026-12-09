/** Anonymous sign-in and the credit wallet. */
import type { AppEnvironment } from "../appTypes";
import type { Hono } from "hono";
import { activeAbuseFlag, enforceAbuseFlag, enforceRateLimit, hashWithSecret, recordAbuseFlag, verifyTurnstileToken } from "../abuse";
import { requireJwt, signJwt } from "../auth";
import { errorResponse } from "../errors";
import { DAILY_CREDITS, DAILY_WINDOW_DAYS, IP_ABUSE_IDENTITY_THRESHOLD, LEDGER_REASONS, MAX_CATCH_UP_CREDITS, MAX_WALLET_BALANCE, TOKEN_LIFETIME_SECONDS, isAnonymousRequest } from "../limits";
import { AccountDeletionPendingError, IdentityConflictError, decodeLedgerCursor, encodeLedgerCursor, hashClientIp, loadWallet, nextClaimAt, provisionAnonymousWallet, serializeLedgerEntry } from "../walletData";
import type { LedgerRow } from "../walletData";

export function registerWalletRoutes(app: Hono<AppEnvironment>): void {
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
}
