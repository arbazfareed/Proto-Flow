/** Removing everything the cloud keeps for one account. */
import { type WorkerEnv } from "./env";
import { PREVIEW_ID_PATTERN } from "./previews";
import { COLLABORATION_ID_PATTERN } from "./limits";
import { DELETED_ACCOUNT_IDS } from "./scheduled";

export interface StoredPreviewRow {
  id: string;
  object_key: string;
}

export interface StoredCollaborationRow {
  id: string;
  object_key: string;
}

export async function removeAccountCloudArtifacts(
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
