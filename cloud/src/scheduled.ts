/** The scheduled clean-up, alert and digest tasks. */
import { type WorkerEnv } from "./env";
import { removeAccountCloudArtifacts } from "./accountData";

export async function sendAbuseDigest(env: WorkerEnv): Promise<void> {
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

export const DELETED_ACCOUNT_IDS = `(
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

export async function endInactiveCollaborationSessions(env: WorkerEnv): Promise<number> {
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
