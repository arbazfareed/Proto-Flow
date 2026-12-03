/** Exporting and deleting an account's cloud data. */
import type { AppEnvironment } from "../appTypes";
import type { Hono } from "hono";
import { requireJwt } from "../auth";
import { errorResponse } from "../errors";
import { removeAccountCloudArtifacts } from "../accountData";
import { serializeLedgerEntry } from "../walletData";
import type { LedgerRow } from "../walletData";

export function registerAccountRoutes(app: Hono<AppEnvironment>): void {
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
}
