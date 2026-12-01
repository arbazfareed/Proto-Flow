/** Live collaboration sessions: tickets, sockets, permissions and ending a session. */
import type { AppEnvironment } from "../appTypes";
import type { Hono } from "hono";
import { enforceRateLimit, hashWithSecret } from "../abuse";
import { requireJwt } from "../auth";
import { errorResponse } from "../errors";
import { COLLABORATION_ID_PATTERN, MAX_COLLABORATION_PROJECT_BYTES } from "../limits";

export function generateCollaborationId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export function parseCollaborationProject(value: unknown): Record<string, unknown> | null {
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

export interface CollaborationTicket {
  sessionId: string;
  accountId: string;
  displayName: string;
}

export function randomTicket(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export function registerCollaborationRoutes(app: Hono<AppEnvironment>): void {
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
}
