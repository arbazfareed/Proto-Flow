/** Metered actions (publishing, code export, AI) and feedback on them. */
import type { AppEnvironment } from "../appTypes";
import type { Hono } from "hono";
import { enforceAbuseFlag, enforceRateLimit, hashWithSecret, recordAbuseFlag } from "../abuse";
import { AiInteractionError, generateInteractionRule } from "../aiInteraction";
import { requireJwt } from "../auth";
import { CodeExportInputError, generateReactCodeArchive } from "../codeExport";
import { errorResponse } from "../errors";
import { generatePreviewId, isPreviewBundle, MAX_PREVIEW_BUNDLE_BYTES, PREVIEW_EXPIRY_SECONDS, removePreviewObjects } from "../previews";
import { MAX_ACTION_BODY_BYTES, MAX_CODE_EXPORT_REQUEST_BYTES, METERED_ACTION_COSTS, UUID_PATTERN, isMeteredActionRequest } from "../limits";
import { generateCollaborationId, parseCollaborationProject } from "./collaborationRoutes";
import { getPreviewBaseUrl } from "./previewRoutes";
import { loadWallet, nextClaimAt } from "../walletData";

export function registerActionRoutes(app: Hono<AppEnvironment>): void {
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
}
