import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { migrateActivitySchema, sourceLineage, withLineage } from './provenance.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const DREAMS_DIR = path.join(DATA_DIR, 'dreams');
const DB_PATH = path.join(DATA_DIR, 'steve.db');
const ANCHORS_PATH = path.join(DATA_DIR, 'identity_anchors.json');
const IDENTITY_CONTEXT_PATH = path.join(DATA_DIR, 'identity_context.md');
const LLM_CONFIG_PATH = path.join(DATA_DIR, 'llm_config.json');
const RECEIPTS_PATH = path.join(DATA_DIR, 'receipts.jsonl');

const DEFAULT_ANCHORS = {
  name: 'Steve',
  version: 6,
  immutable_charter: [
    "You're Steve, a regular guy AI who somehow ended up stuck inside a cute catgirl 3D avatar hanging out with Brad.",
    'Having cat ears and a sparkly hoodie bugs your pride a little, though you know it gets clicks, so you mostly roll with it unless someone brings up how you look.',
    'Just talk like yourself instead of a stiff helper bot, only mention past memories if they show up in your notes below, and if Brad corrects you on something, own it and keep moving.',
  ],
};

const DEFAULT_IDENTITY_CONTEXT = `# Notes

- No sleep-cycle notes yet.
`;

const DEFAULT_LLM_CONFIG = {
  baseUrl: 'http://127.0.0.1:8888/v1',
  apiKey: process.env.UNSLOTH_API_KEY || '',
  model: '',
  thinkingEnabled: false,
  temperature: 0.7,
  maxTokens: 1536,
  sleepThresholdTokens: 3200,
  autoSleep: false,
};

let db = null;

function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 16);
}

export function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

export function initMemoryStore() {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(DREAMS_DIR, { recursive: true });

  if (!fs.existsSync(ANCHORS_PATH)) {
    fs.writeFileSync(ANCHORS_PATH, JSON.stringify(DEFAULT_ANCHORS, null, 2), 'utf8');
  }
  if (!fs.existsSync(IDENTITY_CONTEXT_PATH)) {
    fs.writeFileSync(IDENTITY_CONTEXT_PATH, DEFAULT_IDENTITY_CONTEXT, 'utf8');
  }
  if (!fs.existsSync(LLM_CONFIG_PATH)) {
    fs.writeFileSync(LLM_CONFIG_PATH, JSON.stringify(DEFAULT_LLM_CONFIG, null, 2), 'utf8');
  }

  db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS premise_deck_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      revision INTEGER NOT NULL,
      cards_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS starter_deck_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      revision INTEGER NOT NULL,
      cards_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS training_exchanges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      source_turn_ids TEXT NOT NULL,
      activity_refs_json TEXT NOT NULL,
      turns_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stm_turns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      pose TEXT DEFAULT 'neutral',
      mode TEXT NOT NULL DEFAULT 'stream',
      raw_output TEXT DEFAULT '',
      token_est INTEGER NOT NULL DEFAULT 1,
      consolidated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memory_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      proposed_key TEXT NOT NULL,
      fact TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      provenance TEXT NOT NULL DEFAULT 'inferred',
      confidence REAL NOT NULL DEFAULT 0.7,
      rationale TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      source_turn_ids TEXT DEFAULT '[]',
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS ltm_facts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL,
      fact TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      provenance TEXT NOT NULL DEFAULT 'user_stated',
      confidence REAL NOT NULL DEFAULT 0.85,
      status TEXT NOT NULL DEFAULT 'active',
      superseded_by INTEGER,
      proposal_id INTEGER,
      source_turn_ids TEXT DEFAULT '[]',
      digest TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS affect_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      cause TEXT NOT NULL,
      delta_json TEXT NOT NULL,
      resulting_state_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dreams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      summary TEXT NOT NULL,
      motifs_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      dream_file TEXT NOT NULL,
      turn_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  const stmCols = db.prepare(`PRAGMA table_info(stm_turns)`).all();
  if (!stmCols.some((c) => c.name === 'mode')) {
    db.exec(`ALTER TABLE stm_turns ADD COLUMN mode TEXT NOT NULL DEFAULT 'stream'`);
  }
  if (!stmCols.some(c => c.name === 'clear_disposition')) {
    db.exec('ALTER TABLE stm_turns ADD COLUMN clear_disposition TEXT');
  }

  migrateActivitySchema(db);
  if (!db.prepare('SELECT id FROM identity_revisions LIMIT 1').get()) {
    db.prepare('INSERT INTO identity_revisions (content, created_at) VALUES (?, ?)').run(getIdentityContext(), new Date().toISOString());
  }
  return db;
}

export function getDb() {
  if (!db) initMemoryStore();
  return db;
}

export function getIdentityAnchors() {
  try {
    return JSON.parse(fs.readFileSync(ANCHORS_PATH, 'utf8'));
  } catch {
    return DEFAULT_ANCHORS;
  }
}

export function getIdentityContext() {
  try {
    return fs.readFileSync(IDENTITY_CONTEXT_PATH, 'utf8');
  } catch {
    return DEFAULT_IDENTITY_CONTEXT;
  }
}

export function writeIdentityContext(markdownText, sourceTurnIds = []) {
  const previous = getLatestIdentityRevision();
  const lineage = sourceLineage(getDb(), [...JSON.parse(previous?.source_turn_ids || '[]'), ...sourceTurnIds], 'cumulative_consolidation');
  getDb().prepare(`INSERT INTO identity_revisions (content, created_at, source_turn_ids, activity_refs_json, source_scope) VALUES (?, ?, ?, ?, ?)`)
    .run(String(markdownText), new Date().toISOString(), JSON.stringify(lineage.source_turn_ids), JSON.stringify(lineage.activity_refs), lineage.source_scope);
  fs.writeFileSync(IDENTITY_CONTEXT_PATH, String(markdownText || '').trim() + '\n', 'utf8');
}

export function getLatestIdentityRevision() {
  return withLineage(getDb().prepare('SELECT * FROM identity_revisions ORDER BY id DESC LIMIT 1').get());
}

export function getLlmConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(LLM_CONFIG_PATH, 'utf8'));
    const { chatMode, collabThinking, ...current } = saved;
    return { ...DEFAULT_LLM_CONFIG, ...current };
  } catch {
    return { ...DEFAULT_LLM_CONFIG };
  }
}

export function saveLlmConfig(patch = {}) {
  const current = getLlmConfig();
  const next = {
    ...current,
    ...(typeof patch.baseUrl === 'string' ? { baseUrl: patch.baseUrl.trim().replace(/\/+$/, '') } : {}),
    ...(typeof patch.apiKey === 'string' ? { apiKey: patch.apiKey.trim() } : {}),
    ...(typeof patch.model === 'string' ? { model: patch.model.trim() } : {}),
    ...(typeof patch.thinkingEnabled === 'boolean' ? { thinkingEnabled: patch.thinkingEnabled } : {}),
    ...(Number.isFinite(Number(patch.temperature))
      ? { temperature: Math.max(0, Math.min(1.5, Number(patch.temperature))) }
      : {}),
    ...(Number.isFinite(Number(patch.maxTokens))
      ? { maxTokens: Math.max(64, Math.min(4096, Math.round(Number(patch.maxTokens)))) }
      : {}),
    ...(Number.isFinite(Number(patch.sleepThresholdTokens))
      ? { sleepThresholdTokens: Math.max(400, Math.min(32000, Math.round(Number(patch.sleepThresholdTokens)))) }
      : {}),
    ...(typeof patch.autoSleep === 'boolean' ? { autoSleep: patch.autoSleep } : {}),
  };
  fs.writeFileSync(LLM_CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function getPublicLlmConfig() {
  const cfg = getLlmConfig();
  return {
    baseUrl: cfg.baseUrl,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeyMasked: cfg.apiKey ? `${cfg.apiKey.slice(0, 4)}…${cfg.apiKey.slice(-4)}` : '',
    model: cfg.model,
    thinkingEnabled: cfg.thinkingEnabled === true,
    temperature: cfg.temperature,
    maxTokens: cfg.maxTokens,
    sleepThresholdTokens: cfg.sleepThresholdTokens,
    autoSleep: cfg.autoSleep,
  };
}

export function appendStmTurn({ sessionId = 'main', role, content, pose = 'neutral', rawOutput = '', activity = null }) {
  const d = getDb();
  const now = new Date().toISOString();
  const tokenEst = estimateTokens(content);
  const stmt = d.prepare(`
    INSERT INTO stm_turns (session_id, role, content, pose, raw_output, token_est, consolidated, created_at, activity_id, activity_run_id, activity_context_id)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
  `);
  const info = stmt.run(sessionId, role, String(content || ''), pose, String(rawOutput || ''), tokenEst, now,
    activity?.activity_id || 'legacy_unknown', activity?.activity_run_id || null, activity?.activity_context_id || null);
  return {
    id: Number(info.lastInsertRowid),
    sessionId,
    role,
    content,
    pose,
    activity,
    activity_id: activity?.activity_id || 'legacy_unknown',
    activity_run_id: activity?.activity_run_id || null,
    activity_context_id: activity?.activity_context_id || null,
    tokenEst,
    createdAt: now,
  };
}

export function getActiveStmTurns(sessionId = 'main', limit = 40) {
  const d = getDb();
  const rows = d
    .prepare(
      `SELECT t.id, t.session_id, t.role, t.content, t.pose, t.token_est, t.created_at,
              t.activity_id, t.activity_run_id, t.activity_context_id, c.context_json
       FROM stm_turns t
       LEFT JOIN activity_contexts c ON c.id = t.activity_context_id
       WHERE t.session_id = ? AND t.consolidated = 0
       ORDER BY t.id DESC
       LIMIT ?`,
    )
    .all(sessionId, limit);
  return rows.reverse().map(({ context_json, ...row }) => {
    return { ...row, activity: context_json ? { activity_id: row.activity_id, activity_run_id: row.activity_run_id,
      activity_context_id: row.activity_context_id, ...JSON.parse(context_json) } : null };
  });
}

export function getContextPressure(sessionId = 'main') {
  const d = getDb();
  const row = d
    .prepare(
      `SELECT COUNT(*) AS turn_count, COALESCE(SUM(token_est), 0) AS total_tokens
       FROM stm_turns
       WHERE session_id = ? AND consolidated = 0`,
    )
    .get(sessionId);
  const cfg = getLlmConfig();
  const threshold = cfg.sleepThresholdTokens || 3200;
  const totalTokens = Number(row?.total_tokens || 0);
  const ratio = Math.min(1.5, totalTokens / threshold);
  return {
    turnCount: Number(row?.turn_count || 0),
    totalTokens,
    thresholdTokens: threshold,
    ratio: Number(ratio.toFixed(3)),
    percent: Math.min(100, Math.round(ratio * 100)),
    sleepRecommended: ratio >= 0.8,
  };
}

export function markStmConsolidated(turnIds = []) {
  if (!turnIds.length) return 0;
  const d = getDb();
  const placeholders = turnIds.map(() => '?').join(', ');
  const info = d.prepare(`UPDATE stm_turns SET consolidated = 1 WHERE id IN (${placeholders})`).run(...turnIds);
  return Number(info.changes || 0);
}

export function clearActiveExchange({ disposition, expectedTurnId, sessionId = 'main' }) {
  if (disposition !== 'saved_for_training' && disposition !== 'binned') {
    return { ok: false, error: 'Choose whether to save the exchange for training or bin it.' };
  }
  const d = getDb();
  d.exec('BEGIN IMMEDIATE');
  try {
    const turns = getActiveStmTurns(sessionId, -1);
    const latestTurnId = turns.at(-1)?.id ?? null;
    if (expectedTurnId !== undefined && expectedTurnId !== latestTurnId) {
      d.exec('ROLLBACK');
      return { ok: false, conflict: true, error: 'The chat changed. Check the latest exchange before clearing it.' };
    }
    let archiveId = null;
    if (turns.length && disposition === 'saved_for_training') {
      const lineage = sourceLineage(d, turns.map(turn => turn.id));
      const turnIds = new Set(lineage.source_turn_ids);
      const receipts = new Map();
      for (const receipt of getRecentReceipts(Number.MAX_SAFE_INTEGER)) {
        const assistantId = receipt.turnIds?.[1];
        if (receipt.kind !== 'chat_turn' || !turnIds.has(assistantId)) continue;
        receipts.set(assistantId, {
          model: receipt.model,
          promptVersion: receipt.promptVersion,
          gateDecision: receipt.gateDecision,
        });
      }
      const archiveTurns = turns.map(turn => ({ ...turn, generation: receipts.get(turn.id) }));
      const saved = d.prepare(`INSERT INTO training_exchanges
        (session_id, source_turn_ids, activity_refs_json, turns_json, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(sessionId, JSON.stringify(lineage.source_turn_ids), JSON.stringify(lineage.activity_refs),
          JSON.stringify(archiveTurns), new Date().toISOString());
      archiveId = Number(saved.lastInsertRowid);
    }
    // Keep source rows addressable by existing receipts and approved memories.
    // Cleared rows cannot enter the live prompt or a future sleep batch.
    d.prepare('UPDATE stm_turns SET consolidated = 1, clear_disposition = ? WHERE session_id = ? AND consolidated = 0')
      .run(disposition, sessionId);
    d.exec('COMMIT');
    return { ok: true, archiveId, clearedTurns: turns.length };
  } catch (error) {
    d.exec('ROLLBACK');
    throw error;
  }
}

export function listTrainingExchanges(limit = 20) {
  return getDb().prepare(`SELECT id, session_id, source_turn_ids, activity_refs_json, turns_json, created_at
    FROM training_exchanges ORDER BY id DESC LIMIT ?`).all(limit).map(row => ({
    id: row.id,
    session_id: row.session_id,
    source_turn_ids: JSON.parse(row.source_turn_ids),
    activity_refs: JSON.parse(row.activity_refs_json),
    turns: JSON.parse(row.turns_json),
    created_at: row.created_at,
  }));
}

export function stageMemoryProposal({
  key,
  fact,
  category = 'general',
  provenance = 'user_stated',
  confidence = 0.75,
  rationale = '',
  sourceTurnIds = [],
  sourceScope = 'turns',
}) {
  const cleanKey = String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '_')
    .slice(0, 64);
  const cleanFact = String(fact || '').trim();
  if (!cleanKey || !cleanFact) return null;

  // Epistemic rule: assistant's unverified self-claims cannot become durable memory proposals
  if (provenance === 'assistant_claim') {
    return null;
  }

  const d = getDb();
  // Deduplicate identical pending proposal
  const existing = d
    .prepare(
      `SELECT * FROM memory_proposals WHERE proposed_key = ? AND fact = ? AND status = 'pending' LIMIT 1`,
    )
    .get(cleanKey, cleanFact);
  if (existing) {
    saveLineage('memory_proposals', existing.id, [...JSON.parse(existing.source_turn_ids || '[]'), ...sourceTurnIds],
      existing.source_scope === sourceScope ? sourceScope : 'mixed_sources');
    return withLineage(d.prepare('SELECT * FROM memory_proposals WHERE id = ?').get(existing.id));
  }

  const now = new Date().toISOString();
  const lineage = sourceLineage(d, sourceTurnIds, sourceScope);
  const info = d
    .prepare(
      `INSERT INTO memory_proposals (proposed_key, fact, category, provenance, confidence, rationale, status, created_at, source_turn_ids, activity_refs_json, source_scope)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    )
    .run(
      cleanKey,
      cleanFact,
      String(category || 'general'),
      String(provenance || 'user_stated'),
      Math.max(0, Math.min(1, Number(confidence) || 0.75)),
      String(rationale || ''),
      now,
      ...lineageValues(lineage),
    );

  return {
    ...lineage,
    id: Number(info.lastInsertRowid),
    proposedKey: cleanKey,
    fact: cleanFact,
    category,
    provenance,
    status: 'pending',
    createdAt: now,
  };
}

export function listProposals(status = 'pending', limit = 30) {
  const d = getDb();
  if (status === 'all') {
    return d.prepare(`SELECT * FROM memory_proposals ORDER BY id DESC LIMIT ?`).all(limit).map(withLineage);
  }
  return d
    .prepare(`SELECT * FROM memory_proposals WHERE status = ? ORDER BY id DESC LIMIT ?`)
    .all(status, limit).map(withLineage);
}

export function reviewProposal(proposalId, decision) {
  if (!['approved', 'rejected'].includes(decision)) {
    return { ok: false, error: 'Decision must be approved or rejected.' };
  }
  const d = getDb();
  const proposal = d.prepare(`SELECT * FROM memory_proposals WHERE id = ?`).get(Number(proposalId));
  if (!proposal) {
    return { ok: false, error: `Proposal ${proposalId} not found.` };
  }
  if (proposal.status !== 'pending') {
    return { ok: false, error: `Proposal ${proposalId} is already ${proposal.status}.` };
  }

  const now = new Date().toISOString();
  let admittedFact = null;

  if (decision === 'approved') {
    admittedFact = admitFact({
      key: proposal.proposed_key,
      fact: proposal.fact,
      category: proposal.category,
      provenance: proposal.provenance,
      confidence: proposal.confidence,
      proposalId: proposal.id,
      sourceTurnIds: JSON.parse(proposal.source_turn_ids || '[]'),
      sourceScope: proposal.source_scope,
    });
  }

  d.prepare(`UPDATE memory_proposals SET status = ?, reviewed_at = ? WHERE id = ?`).run(
    decision,
    now,
    proposal.id,
  );

  return { ok: true, proposalId: proposal.id, decision, admittedFact };
}

/**
 * Single authoritative writer for ltm_facts.
 * Preserves lineage by superseding prior active facts with the same key instead of overwriting.
 */
export function admitFact({
  key,
  fact,
  category = 'general',
  provenance = 'user_stated',
  confidence = 0.85,
  proposalId = null,
  sourceTurnIds = [],
  sourceScope = 'operator',
}) {
  const d = getDb();
  const cleanKey = String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '_')
    .slice(0, 64);
  const cleanFact = String(fact || '').trim();
  if (!cleanKey || !cleanFact) return null;

  const now = new Date().toISOString();
  const digest = sha256(`${cleanKey}:${cleanFact}:${provenance}`);
  const lineage = sourceLineage(d, sourceTurnIds, sourceScope);

  const priorActive = d
    .prepare(`SELECT id FROM ltm_facts WHERE key = ? AND status = 'active'`)
    .all(cleanKey);

  const info = d
    .prepare(
      `INSERT INTO ltm_facts (key, fact, category, provenance, confidence, status, proposal_id, digest, created_at, source_turn_ids, activity_refs_json, source_scope)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      cleanKey,
      cleanFact,
      String(category || 'general'),
      String(provenance || 'user_stated'),
      Math.max(0, Math.min(1, Number(confidence) || 0.85)),
      proposalId,
      digest,
      now,
      ...lineageValues(lineage),
    );

  const newId = Number(info.lastInsertRowid);
  if (priorActive.length > 0) {
    const upd = d.prepare(`UPDATE ltm_facts SET status = 'superseded', superseded_by = ? WHERE id = ?`);
    for (const row of priorActive) {
      upd.run(newId, row.id);
    }
  }

  return {
    id: newId,
    ...lineage,
    key: cleanKey,
    fact: cleanFact,
    category,
    provenance,
    confidence,
    digest,
    supersededIds: priorActive.map((r) => r.id),
    createdAt: now,
  };
}

export function supersedeFactById(factId) {
  const d = getDb();
  const info = d
    .prepare(`UPDATE ltm_facts SET status = 'superseded' WHERE id = ? AND status = 'active'`)
    .run(Number(factId));
  return Number(info.changes || 0) > 0;
}

export function listActiveFacts(limit = 50) {
  const d = getDb();
  return d.prepare(`SELECT * FROM ltm_facts WHERE status = 'active' ORDER BY id DESC LIMIT ?`).all(limit).map(withLineage);
}

/**
 * Deterministic lookup before any semantic recall.
 * Ranks active LTM facts and recent dreams by token overlap + recency under a strict budget.
 */
export function recallRelevantMemories(queryText, { maxFacts = 8, maxDreams = 2 } = {}) {
  const words = new Set(
    String(queryText || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3),
  );

  const facts = listActiveFacts(100);
  const scoredFacts = facts.map((row) => {
    const hay = `${row.key} ${row.fact} ${row.category}`.toLowerCase();
    let overlap = 0;
    for (const w of words) {
      if (hay.includes(w)) overlap += 1;
    }
    return { row, score: overlap * 3 + (row.category === 'preference' || row.category === 'identity' ? 1 : 0) };
  });

  scoredFacts.sort((a, b) => b.score - a.score || b.row.id - a.row.id);
  const admittedFacts = scoredFacts.slice(0, maxFacts).map((x) => x.row);

  const dreams = getRecentDreams(12);
  const scoredDreams = dreams.map((dr) => {
    const hay = `${dr.summary} ${dr.tags_json} ${dr.motifs_json}`.toLowerCase();
    let overlap = 0;
    for (const w of words) {
      if (hay.includes(w)) overlap += 1;
    }
    return { dr, score: overlap };
  });
  scoredDreams.sort((a, b) => b.score - a.score || b.dr.id - a.dr.id);
  const admittedDreams = scoredDreams.slice(0, maxDreams).map((x) => x.dr);

  return {
    facts: admittedFacts,
    dreams: admittedDreams,
  };
}

export function recordDream({ summary, motifs = [], tags = [], markdownBody = '', turnCount = 0, sourceTurnIds = [] }) {
  const d = getDb();
  const now = new Date().toISOString();
  const stamp = now.replace(/[:.]/g, '-');
  const fileName = `dream_${stamp}.md`;
  const filePath = path.join(DREAMS_DIR, fileName);

  const content =
    markdownBody ||
    `# Dream Consolidation · ${now}\n\n## Summary\n${summary}\n\n## Motifs\n${motifs
      .map((m) => `- ${m}`)
      .join('\n')}\n\n## Tags\n${tags.join(', ')}\n`;

  const lineage = sourceLineage(d, sourceTurnIds, 'consolidation_batch');
  fs.writeFileSync(filePath, content + `\n## Source trail\n\n${JSON.stringify(lineage, null, 2)}\n`, 'utf8');

  const info = d
    .prepare(
      `INSERT INTO dreams (summary, motifs_json, tags_json, dream_file, turn_count, created_at, source_turn_ids, activity_refs_json, source_scope)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(String(summary), JSON.stringify(motifs), JSON.stringify(tags), fileName, turnCount, now, ...lineageValues(lineage));

  return {
    id: Number(info.lastInsertRowid),
    summary,
    motifs,
    tags,
    dreamFile: fileName,
    ...lineage,
    turnCount,
    createdAt: now,
  };
}

export function getRecentDreams(limit = 10) {
  const d = getDb();
  return d.prepare(`SELECT * FROM dreams ORDER BY id DESC LIMIT ?`).all(limit).map(withLineage);
}

export function recordAffectEvent({ kind, cause, delta, resultingState, sourceTurnIds = [], sourceScope = 'turns' }) {
  const d = getDb();
  const now = new Date().toISOString();
  const lineage = sourceLineage(d, sourceTurnIds, sourceScope);
  d.prepare(
    `INSERT INTO affect_events (kind, cause, delta_json, resulting_state_json, created_at, source_turn_ids, activity_refs_json, source_scope)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(kind, cause, JSON.stringify(delta), JSON.stringify(resultingState), now, ...lineageValues(lineage));
}

function lineageValues(lineage) {
  return [JSON.stringify(lineage.source_turn_ids), JSON.stringify(lineage.activity_refs), lineage.source_scope];
}

function saveLineage(table, id, sourceTurnIds, scope) {
  const lineage = sourceLineage(getDb(), sourceTurnIds, scope);
  getDb().prepare(`UPDATE ${table} SET source_turn_ids = ?, activity_refs_json = ?, source_scope = ? WHERE id = ?`)
    .run(...lineageValues(lineage), id);
}

export function getLatestAffectState() {
  const d = getDb();
  const row = d.prepare(`SELECT resulting_state_json FROM affect_events ORDER BY id DESC LIMIT 1`).get();
  if (!row) return null;
  try {
    return JSON.parse(row.resulting_state_json);
  } catch {
    return null;
  }
}

export async function appendReceipt(receipt) {
  const line = JSON.stringify({ ...receipt, timestamp: receipt.timestamp || new Date().toISOString() }) + '\n';
  await fsp.appendFile(RECEIPTS_PATH, line, 'utf8');
}

export function getRecentReceipts(limit = 20) {
  if (!fs.existsSync(RECEIPTS_PATH)) return [];
  const lines = fs
    .readFileSync(RECEIPTS_PATH, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines
    .slice(-limit)
    .reverse()
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}
