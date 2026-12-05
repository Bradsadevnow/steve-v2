import crypto from 'node:crypto';
import { getDb, appendStmTurn } from './memory.mjs';
import { getActivityDefinition, listActivities } from './activity-registry.mjs';
import { activityRef } from './provenance.mjs';
export { listActivities };

function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
export function getActivityContext(contextId) {
  const row = getDb().prepare('SELECT * FROM activity_contexts WHERE id = ?').get(contextId);
  if (!row) return null;
  return freeze({ activity_id: row.activity_id, activity_run_id: row.activity_run_id,
    activity_context_id: row.id, definition_version: row.definition_version,
    ...JSON.parse(row.context_json), created_at: row.created_at });
}
export function getCurrentActivity(sessionId = 'main') {
  const saved = getDb().prepare('SELECT activity_context_id FROM activity_sessions WHERE session_id = ?').get(sessionId);
  return saved ? getActivityContext(saved.activity_context_id) : changeActivity({ sessionId, activityId: 'open_conversation', initial: true });
}

// Activity definitions return temporary context and private run state only.
// They never receive memory, affect, identity, or stage mutation callbacks.
export function changeActivity({ sessionId = 'main', activityId, action, payload = {}, end = false, initial = false, expectedContextId }) {
  if ([Boolean(activityId), Boolean(action), end].filter(Boolean).length !== 1) {
    throw new Error('Choose one activity command to run.');
  }
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const pointer = db.prepare('SELECT activity_context_id FROM activity_sessions WHERE session_id = ?').get(sessionId);
    const previous = pointer ? getActivityContext(pointer.activity_context_id) : null;
    if (expectedContextId && previous?.activity_context_id !== expectedContextId) throw new Error('Activity changed in another window. Refresh and try again.');
    const id = end ? 'open_conversation' : (action ? previous?.activity_id : activityId);
    const def = getActivityDefinition(id);
    const now = new Date().toISOString();
    let runId;
    let result;
    let eventType;
    if (action) {
      const handler = def.actions && Object.hasOwn(def.actions, action) ? def.actions[action] : null;
      if (!handler) throw new Error(`Unknown action for ${id}: ${action}`);
      const run = db.prepare('SELECT state_json FROM activity_runs WHERE id = ?').get(previous.activity_run_id);
      result = handler.apply({ context: structuredClone(previous.context), state: JSON.parse(run.state_json), payload });
      runId = previous.activity_run_id;
      eventType = action;
    } else {
      if (previous) db.prepare('UPDATE activity_runs SET ended_at = ? WHERE id = ?').run(now, previous.activity_run_id);
      runId = crypto.randomUUID();
      result = def.start({ payload });
      eventType = end ? 'ended' : (initial ? 'initialized' : 'started');
      db.prepare('INSERT INTO activity_runs (id, session_id, activity_id, definition_version, started_at) VALUES (?, ?, ?, ?, ?)')
        .run(runId, sessionId, id, def.version, now);
    }
    const context = {
      summary: String(result.context.summary || ''), objective: String(result.context.objective || ''),
      rules: (result.context.rules || []).map(String), data: result.context.data || {},
    };
    const contextId = crypto.randomUUID();
    db.prepare('INSERT INTO activity_contexts (id, activity_id, activity_run_id, definition_version, context_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(contextId, id, runId, def.version, JSON.stringify({ label: def.label, context }), now);
    db.prepare('UPDATE activity_runs SET state_json = ? WHERE id = ?').run(JSON.stringify(result.state || {}), runId);
    db.prepare('INSERT INTO activity_sessions VALUES (?, ?) ON CONFLICT(session_id) DO UPDATE SET activity_context_id=excluded.activity_context_id').run(sessionId, contextId);
    const snapshot = getActivityContext(contextId);
    let turn = null;
    // After Save for training or Bin, the chat no longer holds the round being ended. Writing the
    // "Ended" line then would start the new chat with the old card, and Steve would pick it back up.
    // The end is still recorded in activity_events below.
    const roundInChat = !end || !previous || Boolean(db.prepare(`SELECT 1 FROM stm_turns
      WHERE session_id = ? AND consolidated = 0 AND activity_run_id = ? LIMIT 1`).get(sessionId, previous.activity_run_id));
    if (!initial && roundInChat) {
      const text = end ? `Ended ${previous?.label || 'activity'}. Returned to Open Conversation.`
        : `${action ? `Activity action: ${action}` : 'Started activity'} — ${def.label}. ${context.summary}${context.data.challenge ? ` Challenge: ${context.data.challenge}` : ''}`;
      turn = appendStmTurn({ sessionId, role: 'system', content: text, activity: end && previous ? previous : snapshot });
    }
    db.prepare(`INSERT INTO activity_events (session_id, event_type, activity_id, activity_run_id, activity_context_id, previous_context_id, created_at, source_turn_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(sessionId, eventType, id, runId, contextId, previous?.activity_context_id || null, now, turn?.id || null);
    db.exec('COMMIT');
    return snapshot;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function describeActivity(snapshot) {
  return snapshot ? JSON.stringify({ ...activityRef(snapshot), label: snapshot.label, context: snapshot.context }) : 'Legacy activity unknown';
}

export function listStarterDraws(activity) {
  if (activity.activity_id !== 'conversation_starters') return [];
  return getDb().prepare(`SELECT context_json FROM activity_contexts
    WHERE activity_run_id = ? AND json_extract(context_json, '$.context.data.question_id') IS NOT NULL
    ORDER BY rowid DESC LIMIT 12`).all(activity.activity_run_id).map(({ context_json }) => {
    const { question, topic_label, draw_number, question_id } = JSON.parse(context_json).context.data;
    return { question, topic_label, draw_number, question_id };
  });
}
