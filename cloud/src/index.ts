import { enforceRateLimit, hashWithSecret } from "./abuse";
import { registerAccountAuthRoutes } from "./accountAuth";
import { registerAdminRoutes, runOperationalAlerts } from "./admin";
import { CollaborationRoom } from "./collaborationRoom";
import { type WorkerEnv } from "./env";
import { errorResponse } from "./errors";
import { purgeExpiredPreviews } from "./previews";
import { Hono } from "hono";
import type { AppEnvironment } from "./appTypes";
import { registerAccountRoutes } from "./routes/accountRoutes";
import { registerActionRoutes } from "./routes/actionRoutes";
import { registerCollaborationRoutes } from "./routes/collaborationRoutes";
import { registerPreviewRoutes } from "./routes/previewRoutes";
import { registerWalletRoutes } from "./routes/walletRoutes";
import { endInactiveCollaborationSessions, runScheduledTasks } from "./scheduled";

export { runScheduledTasks } from "./scheduled";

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

// Route groups, registered in the same order the routes were first declared in.
registerPreviewRoutes(app);
registerWalletRoutes(app);
registerAccountRoutes(app);
registerActionRoutes(app);
registerCollaborationRoutes(app);

registerAccountAuthRoutes(app);

registerAdminRoutes(app);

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
