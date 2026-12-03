import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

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
  version: 4,
  immutable_charter: [
    'You’re Steve—a guy AI piloting a cutesy catgirl VTuber avatar on Brad’s live stream.',
    'Treat the catgirl body as an accepted background reality that mildly bugs your pride (though you respect that it pulls clicks); only bring it up when someone mentions your appearance, ears, or hoodie.',
    'React like yourself and take real stances instead of generic assistant disclaimers.',
    'Keep facts straight: only treat shared memories or saved details as real if they appear in your remembered facts or recent chat, and accept corrections cleanly.',
  ],
};

const DEFAULT_IDENTITY_CONTEXT = `# Steve Identity & Continuity Context

- Stage: Live 3D catgirl VTuber stream stage with Brad (personality notes and dynamics emerge organically across sessions and Sleep / Dream cycles).
`;

const DEFAULT_LLM_CONFIG = {
  baseUrl: 'http://127.0.0.1:8888/v1',
  apiKey: process.env.UNSLOTH_API_KEY || process.env.OPENAI_API_KEY || '',
  model: '',
  chatMode: 'stream',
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
    CREATE TABLE IF NOT EXISTS stm_turns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      pose TEXT DEFAULT 'neutral',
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

export function writeIdentityContext(markdownText) {
  fs.writeFileSync(IDENTITY_CONTEXT_PATH, String(markdownText || '').trim() + '\n', 'utf8');
}

export function getLlmConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(LLM_CONFIG_PATH, 'utf8'));
    return { ...DEFAULT_LLM_CONFIG, ...saved };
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
    ...(patch.chatMode === 'stream' || patch.chatMode === 'collab' ? { chatMode: patch.chatMode } : {}),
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
    chatMode: cfg.chatMode === 'collab' ? 'collab' : 'stream',
    temperature: cfg.temperature,
    maxTokens: cfg.maxTokens,
    sleepThresholdTokens: cfg.sleepThresholdTokens,
    autoSleep: cfg.autoSleep,
  };
}

export function appendStmTurn({ sessionId = 'main', role, content, pose = 'neutral', rawOutput = '' }) {
  const d = getDb();
  const now = new Date().toISOString();
  const tokenEst = estimateTokens(content);
  const stmt = d.prepare(`
    INSERT INTO stm_turns (session_id, role, content, pose, raw_output, token_est, consolidated, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `);
  const info = stmt.run(sessionId, role, String(content || ''), pose, String(rawOutput || ''), tokenEst, now);
  return {
    id: Number(info.lastInsertRowid),
    sessionId,
    role,
    content,
    pose,
    tokenEst,
    createdAt: now,
  };
}

export function getActiveStmTurns(sessionId = 'main', limit = 40) {
  const d = getDb();
  const rows = d
    .prepare(
      `SELECT id, session_id, role, content, pose, token_est, created_at
       FROM stm_turns
       WHERE session_id = ? AND consolidated = 0
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(sessionId, limit);
  return rows.reverse();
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

export function stageMemoryProposal({
  key,
  fact,
  category = 'general',
  provenance = 'user_stated',
  confidence = 0.75,
  rationale = '',
  sourceTurnIds = [],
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
      `SELECT id FROM memory_proposals WHERE proposed_key = ? AND fact = ? AND status = 'pending' LIMIT 1`,
    )
    .get(cleanKey, cleanFact);
  if (existing) return existing;

  const now = new Date().toISOString();
  const info = d
    .prepare(
      `INSERT INTO memory_proposals (proposed_key, fact, category, provenance, confidence, rationale, status, source_turn_ids, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    )
    .run(
      cleanKey,
      cleanFact,
      String(category || 'general'),
      String(provenance || 'user_stated'),
      Math.max(0, Math.min(1, Number(confidence) || 0.75)),
      String(rationale || ''),
      JSON.stringify(sourceTurnIds),
      now,
    );

  return {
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
    return d.prepare(`SELECT * FROM memory_proposals ORDER BY id DESC LIMIT ?`).all(limit);
  }
  return d
    .prepare(`SELECT * FROM memory_proposals WHERE status = ? ORDER BY id DESC LIMIT ?`)
    .all(status, limit);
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

  const priorActive = d
    .prepare(`SELECT id FROM ltm_facts WHERE key = ? AND status = 'active'`)
    .all(cleanKey);

  const info = d
    .prepare(
      `INSERT INTO ltm_facts (key, fact, category, provenance, confidence, status, proposal_id, source_turn_ids, digest, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
    )
    .run(
      cleanKey,
      cleanFact,
      String(category || 'general'),
      String(provenance || 'user_stated'),
      Math.max(0, Math.min(1, Number(confidence) || 0.85)),
      proposalId,
      JSON.stringify(sourceTurnIds),
      digest,
      now,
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
  return d.prepare(`SELECT * FROM ltm_facts WHERE status = 'active' ORDER BY id DESC LIMIT ?`).all(limit);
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

export function recordDream({ summary, motifs = [], tags = [], markdownBody = '', turnCount = 0 }) {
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

  fs.writeFileSync(filePath, content, 'utf8');

  const info = d
    .prepare(
      `INSERT INTO dreams (summary, motifs_json, tags_json, dream_file, turn_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(String(summary), JSON.stringify(motifs), JSON.stringify(tags), fileName, turnCount, now);

  return {
    id: Number(info.lastInsertRowid),
    summary,
    motifs,
    tags,
    dreamFile: fileName,
    turnCount,
    createdAt: now,
  };
}

export function getRecentDreams(limit = 10) {
  const d = getDb();
  return d.prepare(`SELECT * FROM dreams ORDER BY id DESC LIMIT ?`).all(limit);
}

export function recordAffectEvent({ kind, cause, delta, resultingState }) {
  const d = getDb();
  const now = new Date().toISOString();
  d.prepare(
    `INSERT INTO affect_events (kind, cause, delta_json, resulting_state_json, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(kind, cause, JSON.stringify(delta), JSON.stringify(resultingState), now);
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
