/** Shared preview pages and the person's own previews. */
import type { AppEnvironment } from "../appTypes";
import type { Hono } from "hono";
import { requireJwt } from "../auth";
import { errorResponse } from "../errors";
import { buildSandboxedPreviewDocument, isPreviewBundle, PREVIEW_EXPIRY_SECONDS, PREVIEW_ID_PATTERN, removePreviewObjects } from "../previews";

export function getPreviewBaseUrl(requestUrl: string, configuredUrl?: string): string {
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

export function registerPreviewRoutes(app: Hono<AppEnvironment>): void {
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
}
