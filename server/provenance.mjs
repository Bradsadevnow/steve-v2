// Source attribution is derived from stored turns, never from model-supplied IDs
// for activities. Legacy records remain explicitly unknown.
export function sourceLineage(db, sourceTurnIds = [], scope = 'turns') {
  const ids = [...new Set(sourceTurnIds.filter(Number.isSafeInteger))];
  if (!ids.length) return { source_turn_ids: [], activity_refs: [], source_scope: scope };
  const rows = db.prepare(`SELECT id, activity_id, activity_run_id, activity_context_id
    FROM stm_turns WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).all(...ids);
  if (rows.length !== ids.length) throw new Error('Unknown source turn in memory lineage.');
  const refs = new Map();
  for (const row of rows) {
    const ref = { activity_id: row.activity_id, activity_run_id: row.activity_run_id, activity_context_id: row.activity_context_id };
    refs.set(JSON.stringify(ref), ref);
  }
  return { source_turn_ids: rows.map(r => r.id), activity_refs: [...refs.values()], source_scope: scope };
}

export function withLineage(row) {
  return row ? { ...row, activity_refs: JSON.parse(row.activity_refs_json || '[]') } : row;
}

export function activityRef(snapshot) {
  return {
    activity_id: snapshot.activity_id,
    activity_run_id: snapshot.activity_run_id,
    activity_context_id: snapshot.activity_context_id,
  };
}

export function migrateActivitySchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS activity_runs (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, activity_id TEXT NOT NULL,
      definition_version INTEGER NOT NULL, started_at TEXT NOT NULL, ended_at TEXT,
      state_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS activity_contexts (
      id TEXT PRIMARY KEY, activity_id TEXT NOT NULL, activity_run_id TEXT NOT NULL,
      definition_version INTEGER NOT NULL, context_json TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity_sessions (
      session_id TEXT PRIMARY KEY, activity_context_id TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, event_type TEXT NOT NULL,
      activity_id TEXT NOT NULL, activity_run_id TEXT NOT NULL, activity_context_id TEXT NOT NULL,
      previous_context_id TEXT, created_at TEXT NOT NULL, source_turn_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS identity_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, content TEXT NOT NULL, created_at TEXT NOT NULL,
      source_turn_ids TEXT NOT NULL DEFAULT '[]', activity_refs_json TEXT NOT NULL DEFAULT '[]',
      source_scope TEXT NOT NULL DEFAULT 'legacy_unknown'
    );
  `);
  const add = (table, name, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  };
  add('stm_turns', 'activity_id', "TEXT NOT NULL DEFAULT 'legacy_unknown'");
  add('stm_turns', 'activity_run_id', 'TEXT');
  add('stm_turns', 'activity_context_id', 'TEXT');
  for (const table of ['memory_proposals', 'ltm_facts', 'dreams', 'affect_events']) {
    add(table, 'source_turn_ids', "TEXT NOT NULL DEFAULT '[]'");
    add(table, 'activity_refs_json', "TEXT NOT NULL DEFAULT '[]'");
    add(table, 'source_scope', "TEXT NOT NULL DEFAULT 'legacy_unknown'");
  }
  db.exec('CREATE INDEX IF NOT EXISTS stm_activity_context ON stm_turns(activity_context_id)');
}
