import { randomUUID } from 'node:crypto';
import { getDb } from './memory.mjs';
import { APPRAISAL_FAMILIES } from './appraisal.mjs';
import { parseWithCurrentReactions } from './reactions.mjs';

export const FEEDBACK_CRITERIA = ['appraisal', 'recall', 'expression', 'mood', 'repetition'];

export function recordBehaviorEvent(turn, kind, data = {}) {
  return getDb().prepare('INSERT INTO behavior_events (turn_id, attempt_id, kind, data_json, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(turn.id, turn.attemptId, kind, JSON.stringify(data), new Date().toISOString()).lastInsertRowid;
}

export function beginBehaviorTurn({ activity, sessionId, trigger, retryId }) {
  const db = getDb();
  const attemptId = randomUUID();
  const startedAt = new Date().toISOString();
  if (retryId !== undefined) {
    const prior = db.prepare(`SELECT b.*, t.content, t.role, t.clear_disposition FROM behavior_turns b
      JOIN stm_turns t ON t.id = b.stimulus_id WHERE b.id = ? AND b.session_id = ?`).get(String(retryId), sessionId);
    if (!prior || !['cancelled', 'failed'].includes(prior.status) || prior.reply_id ||
        prior.activity_context_id !== activity.activity_context_id || prior.clear_disposition === 'binned' ||
        prior.clear_disposition === 'saved_for_training') {
      throw new Error('This turn can only be retried before it has a reply and while its activity is current.');
    }
    db.prepare("UPDATE behavior_turns SET attempt_id = ?, status = 'running' WHERE id = ?").run(attemptId, prior.id);
    db.prepare('UPDATE stm_turns SET consolidated = 0, clear_disposition = NULL WHERE id = ?').run(prior.stimulus_id);
    const turn = { id: prior.id, number: prior.number, attemptId, stimulusId: prior.stimulus_id, text: prior.content, trigger: prior.trigger };
    recordBehaviorEvent(turn, 'stimulus', { retry: true, trigger: prior.trigger });
    return turn;
  }
  const id = randomUUID();
  const row = db.prepare(`INSERT INTO behavior_turns
    (id, session_id, activity_id, activity_run_id, activity_context_id, activity_label, trigger, status, attempt_id, started_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, ?)
    RETURNING number`).get(id, sessionId, activity.activity_id, activity.activity_run_id, activity.activity_context_id, activity.label, trigger, attemptId, startedAt);
  const turn = { id, number: row.number, attemptId, trigger };
  recordBehaviorEvent(turn, 'stimulus', { trigger });
  return turn;
}

export function linkBehaviorStimulus(turn, stimulusId) {
  turn.stimulusId = stimulusId;
  getDb().prepare('UPDATE behavior_turns SET stimulus_id = ? WHERE id = ?').run(stimulusId, turn.id);
}

export function commitBehaviorTurn(turn, replyId, summary) {
  getDb().prepare(`UPDATE behavior_turns SET reply_id = ?, status = 'committed', summary_json = ? WHERE id = ?`)
    .run(replyId, JSON.stringify(summary), turn.id);
  recordBehaviorEvent(turn, 'commit', { replyId, ...summary });
}

export function interruptBehaviorTurn(turn, cancelled, reason) {
  const db = getDb();
  const status = cancelled ? 'cancelled' : 'failed';
  const changed = db.prepare("UPDATE behavior_turns SET status = ? WHERE id = ? AND attempt_id = ? AND status = 'running'")
    .run(status, turn.id, turn.attemptId).changes;
  if (!changed) return;
  if (turn.stimulusId) {
    db.prepare("UPDATE stm_turns SET consolidated = 1, clear_disposition = 'interrupted' WHERE id = ?").run(turn.stimulusId);
  }
  recordBehaviorEvent(turn, status, { reason });
}

export function recoverBehaviorTurns() {
  const rows = getDb().prepare("SELECT id, attempt_id, stimulus_id FROM behavior_turns WHERE status = 'running'").all();
  for (const row of rows) interruptBehaviorTurn({ id: row.id, attemptId: row.attempt_id, stimulusId: row.stimulus_id }, true, 'Server restarted before commit.');
}

function serializeFeedback(row) {
  const { ratings_json, ...rest } = row;
  return { ...rest, ratings: JSON.parse(ratings_json) };
}

export function saveBehaviorFeedback(turnId, { note = '', ratings = {} } = {}, source = 'cockpit') {
  const db = getDb();
  const turn = db.prepare('SELECT number FROM behavior_turns WHERE id = ?').get(String(turnId));
  if (!turn) throw new Error('Choose a recorded turn first.');
  if (typeof note !== 'string' || note.length > 4000 || !ratings || typeof ratings !== 'object' || Array.isArray(ratings)) {
    throw new Error('Provide a note of up to 4,000 characters or optional ratings.');
  }
  const provided = Object.entries(ratings);
  if (provided.some(([criterion, rating]) => !FEEDBACK_CRITERIA.includes(criterion) || !['worked', 'needs_work', 'not_observed'].includes(rating))) {
    throw new Error('Unknown feedback rating.');
  }
  if (!note.trim() && !provided.length) throw new Error('Add a note or a rating.');
  const row = db.prepare(`INSERT INTO behavior_feedback (turn_id, source, note, ratings_json, created_at)
    VALUES (?, ?, ?, ?, ?) RETURNING *`).get(String(turnId), source, note.trim(), JSON.stringify(ratings), new Date().toISOString());
  return { number: turn.number, feedback: serializeFeedback(row) };
}

export function latestCommittedBehaviorTurn() {
  return getDb().prepare("SELECT id, number FROM behavior_turns WHERE status = 'committed' ORDER BY number DESC LIMIT 1").get() || null;
}

export function getBehaviorPlayback(id) {
  const event = getDb().prepare(`SELECT e.id, e.data_json FROM behavior_events e
    JOIN behavior_turns b ON b.id = e.turn_id
    WHERE b.id = ? AND b.status = 'committed' AND e.kind = 'performance' ORDER BY e.id DESC LIMIT 1`).get(id);
  return event ? { ...parseWithCurrentReactions(event.data_json), eventId: event.id } : null;
}

function serializeEvent(row) {
  const { data_json, ...rest } = row;
  return { ...rest, data: parseWithCurrentReactions(data_json) };
}

export function getBehaviorDetail(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM behavior_turns WHERE id = ?').get(String(id));
  if (!row) return null;
  const { summary_json, ...turn } = row;
  const dialogue = db.prepare(`SELECT role, content FROM stm_turns WHERE id IN (?, ?) AND (clear_disposition IS NULL OR clear_disposition = 'saved_for_training') ORDER BY id`)
    .all(row.stimulus_id, row.reply_id);
  const events = db.prepare('SELECT * FROM behavior_events WHERE turn_id = ? ORDER BY id').all(String(id)).map(serializeEvent);
  const factText = db.prepare('SELECT fact AS text FROM ltm_facts WHERE id = ?');
  const dreamText = db.prepare('SELECT summary AS text FROM dreams WHERE id = ?');
  return {
    turn: { ...turn, ...JSON.parse(summary_json) }, dialogue,
    events: events.map(event => {
      if (event.kind !== 'recall') return event;
      const withText = items => (items || []).map(item => ({
        ...item, text: (item.kind === 'dream' ? dreamText : factText).get(item.id)?.text,
      }));
      return { ...event, data: { ...event.data, selected: withText(event.data.selected), skipped: withText(event.data.skipped),
        ...(Array.isArray(event.data.displaced) ? { displaced: withText(event.data.displaced) } : {}) } };
    }),
    feedback: db.prepare('SELECT * FROM behavior_feedback WHERE turn_id = ? ORDER BY id').all(String(id)).map(serializeFeedback),
  };
}

// The most recent tool attempts, newest first, for the Tools tab's receipts
// feed. Each is one 'tool' behavior event, tagged with its turn number.
export function listToolReceipts(limit = 20) {
  const n = Math.max(1, Math.min(100, Number(limit) || 20));
  const rows = getDb().prepare(`SELECT e.id, e.data_json, e.created_at, b.number
    FROM behavior_events e JOIN behavior_turns b ON b.id = e.turn_id
    WHERE e.kind = 'tool' ORDER BY e.id DESC LIMIT ?`).all(n);
  return rows.map(({ data_json, ...row }) => ({ ...row, ...parseWithCurrentReactions(data_json) }));
}

export function getToolReceipt(id) {
  const row = getDb().prepare(`SELECT e.id, e.data_json, e.created_at, b.number
    FROM behavior_events e JOIN behavior_turns b ON b.id = e.turn_id
    WHERE e.id = ? AND e.kind = 'tool'`).get(Number(id));
  if (!row) return null;
  const { data_json, ...rest } = row;
  return { ...rest, ...parseWithCurrentReactions(data_json) };
}

export function listBehaviorTurns({ from, to } = {}) {
  const db = getDb();
  const start = typeof from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : '';
  const end = typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to + 'T23:59:59.999Z' : '9999';
  const rows = db.prepare(`SELECT b.number, b.id, b.activity_id, b.activity_run_id, b.activity_label, b.status, b.started_at, b.summary_json,
    (SELECT substr(stimulus.content, 1, 96) FROM stm_turns stimulus WHERE stimulus.id = b.stimulus_id AND
       (stimulus.clear_disposition IS NULL OR stimulus.clear_disposition = 'saved_for_training')) AS stimulus,
    (SELECT e.data_json FROM behavior_events e WHERE e.turn_id = b.id AND e.kind = 'performance' ORDER BY e.id DESC LIMIT 1) AS playback_json,
    (SELECT group_concat(f.ratings_json, char(10) ORDER BY f.id) FROM behavior_feedback f WHERE f.turn_id = b.id) AS ratings_lines
    FROM behavior_turns b WHERE b.started_at >= ? AND b.started_at <= ? ORDER BY b.number DESC LIMIT 501`).all(start, end);
  return { families: APPRAISAL_FAMILIES.map(({ id, label }) => ({ id, label })),
    clipped: rows.length > 500, turns: rows.slice(0, 500).map(({ summary_json, playback_json, ratings_lines, ...row }) => ({
    ...row, ...parseWithCurrentReactions(summary_json), playback: playback_json ? parseWithCurrentReactions(playback_json) : null,
    ratings: Object.assign({}, ...(ratings_lines || '').split('\n').filter(Boolean).map(JSON.parse)),
  })) };
}
