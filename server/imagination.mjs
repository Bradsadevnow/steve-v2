// Steve's Imagination: a persistent fictional inner world grown from his dreams
// using the AISF mutation grammar (CREATE, RELATE, CONSTRAIN, OCCUR, NAME).
// Kept strictly separate from factual memory (ltm_facts) and core identity.
import fs from 'node:fs';
import path from 'node:path';
import { callOpenAiChat, getOpenAiConfig } from './llm.mjs';
import { generateDreamImage, HOUSE_STYLE } from './dream-show.mjs';
import { DATA_DIR, getDb } from './memory.mjs';

export const IMAGINATION_TYPES = ['place', 'character', 'artifact', 'event'];
export const AISF_VERBS = ['CREATE', 'RELATE', 'CONSTRAIN', 'OCCUR', 'NAME', 'DESCRIBE'];
const VALID_TYPES = new Set(IMAGINATION_TYPES);
const VALID_VERBS = new Set(AISF_VERBS);
const CHARS_PER_TOKEN = 4;
const TIMEOUT_MS = 120_000;

let seedInFlight = false;
export const isSeedingImagination = () => seedInFlight;

/** Ensure the imagination_* tables exist in the given SQLite database. */
export function ensureImaginationTables(d = getDb()) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS imagination_nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      details TEXT NOT NULL DEFAULT '',
      anchor_image TEXT NOT NULL DEFAULT '',
      aliases_json TEXT NOT NULL DEFAULT '[]',
      source_dream_id INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS imagination_edges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id INTEGER NOT NULL,
      relation TEXT NOT NULL COLLATE NOCASE,
      to_id INTEGER NOT NULL,
      source_dream_id INTEGER,
      created_at TEXT NOT NULL,
      UNIQUE(from_id, relation, to_id)
    );
    CREATE TABLE IF NOT EXISTS imagination_constraints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_id INTEGER NOT NULL,
      rule TEXT NOT NULL COLLATE NOCASE,
      value TEXT NOT NULL,
      source_dream_id INTEGER,
      created_at TEXT NOT NULL,
      UNIQUE(target_id, rule, value)
    );
  `);
  const cols = d.prepare('PRAGMA table_info(imagination_nodes)').all().map(c => c.name);
  if (!cols.includes('details')) {
    d.exec("ALTER TABLE imagination_nodes ADD COLUMN details TEXT NOT NULL DEFAULT ''");
  }
  if (!cols.includes('anchor_image')) {
    d.exec("ALTER TABLE imagination_nodes ADD COLUMN anchor_image TEXT NOT NULL DEFAULT ''");
  }
}

/** Normalize parentheses in entity names so they never break the paren-delimited grammar. */
export function cleanName(value) {
  return String(value ?? '')
    .replace(/\s*\(\s*([^)]*?)\s*\)/g, ' - $1')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitArgs(inner, count) {
  const args = [];
  let rest = inner;
  for (let i = 0; i < count - 1; i++) {
    const idx = rest.indexOf(',');
    if (idx === -1) return null;
    args.push(cleanName(rest.slice(0, idx)));
    rest = rest.slice(idx + 1);
  }
  args.push(cleanName(rest));
  return args;
}

/** Parse AISF mutation lines verbatim without silently repairing malformed lines. */
export function parseAisfLines(rawText) {
  const valid = [];
  const rejected = [];
  for (const rawLine of String(rawText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const match = /^([A-Z]+)\((.+)\)\s*;?$/.exec(line);
    if (!match) {
      if (/^[A-Za-z_]+\s*\(/.test(line) || line.includes('|')) {
        rejected.push({ line, reason: 'grammar_mismatch' });
      }
      continue;
    }
    const verb = match[1];
    if (!VALID_VERBS.has(verb)) {
      rejected.push({ line, reason: `unknown_verb:${verb}` });
      continue;
    }
    const expectedArgs = verb === 'RELATE' || verb === 'CONSTRAIN' ? 3 : 2;
    const args = splitArgs(match[2], expectedArgs);
    if (!args || args.some(a => !a)) {
      rejected.push({ line, reason: `arity_mismatch:${verb}` });
      continue;
    }
    valid.push({ verb, args, line });
  }
  return { valid, rejected };
}

function findNode(d, nameOrAlias) {
  const target = cleanName(nameOrAlias).toLowerCase();
  if (!target) return null;
  const direct = d.prepare('SELECT * FROM imagination_nodes WHERE lower(name) = ?').get(target);
  if (direct) return direct;
  const all = d.prepare('SELECT * FROM imagination_nodes').all();
  for (const row of all) {
    let aliases = [];
    try { aliases = JSON.parse(row.aliases_json || '[]'); } catch { aliases = []; }
    if (aliases.some(a => String(a).toLowerCase() === target)) return row;
  }
  return null;
}

/** Apply parsed AISF mutations in two phases (nodes first, then edges/details) and return counts + rejections. */
export function applyAisfMutations(rawText, { sourceDreamId = null, db = getDb() } = {}) {
  ensureImaginationTables(db);
  const { valid, rejected } = parseAisfLines(rawText);
  const now = new Date().toISOString();
  const applied = [];
  const phase2 = [];

  // Phase 1: create nodes (CREATE and OCCUR) so line order never breaks references.
  for (const item of valid) {
    const { verb, args, line } = item;
    if (verb === 'CREATE') {
      const type = args[0].toLowerCase();
      const name = args[1];
      if (!VALID_TYPES.has(type)) {
        rejected.push({ line, reason: `invalid_type:${type}` });
        continue;
      }
      if (!findNode(db, name)) {
        db.prepare('INSERT INTO imagination_nodes (type, name, details, aliases_json, source_dream_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(type, name, '', '[]', sourceDreamId, now);
        applied.push(line);
      }
      continue;
    }
    if (verb === 'OCCUR') {
      const [eventName] = args;
      if (!findNode(db, eventName)) {
        db.prepare('INSERT INTO imagination_nodes (type, name, details, aliases_json, source_dream_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run('event', eventName, '', '[]', sourceDreamId, now);
        applied.push(line);
      }
      phase2.push(item);
      continue;
    }
    phase2.push(item);
  }

  // Phase 2: relationships, constraints, descriptions, names, and event participants.
  for (const item of phase2) {
    const { verb, args, line } = item;
    if (verb === 'RELATE') {
      const [subj, relation, obj] = args;
      const from = findNode(db, subj);
      const to = findNode(db, obj);
      if (!from || !to || from.id === to.id) {
        rejected.push({ line, reason: !from || !to ? 'unknown_node' : 'self_relation' });
        continue;
      }
      const res = db.prepare('INSERT OR IGNORE INTO imagination_edges (from_id, relation, to_id, source_dream_id, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(from.id, relation.toLowerCase(), to.id, sourceDreamId, now);
      if (res.changes) applied.push(line);
      continue;
    }

    if (verb === 'CONSTRAIN') {
      const [targetName, rule, value] = args;
      const target = findNode(db, targetName);
      if (!target) {
        rejected.push({ line, reason: 'unknown_node' });
        continue;
      }
      const res = db.prepare('INSERT OR IGNORE INTO imagination_constraints (target_id, rule, value, source_dream_id, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(target.id, rule.toLowerCase(), value, sourceDreamId, now);
      if (res.changes) applied.push(line);
      continue;
    }

    if (verb === 'DESCRIBE') {
      const [targetName, detail] = args;
      const target = findNode(db, targetName);
      if (!target) {
        rejected.push({ line, reason: 'unknown_node' });
        continue;
      }
      const existing = String(target.details || '').trim();
      if (!existing.toLowerCase().includes(detail.toLowerCase())) {
        const next = existing ? `${existing}; ${detail}` : detail;
        db.prepare('UPDATE imagination_nodes SET details = ? WHERE id = ?').run(next, target.id);
        applied.push(line);
      }
      continue;
    }

    if (verb === 'OCCUR') {
      const [eventName, participantName] = args;
      const ev = findNode(db, eventName);
      const participant = findNode(db, participantName);
      if (ev && participant && ev.id !== participant.id) {
        db.prepare('INSERT OR IGNORE INTO imagination_edges (from_id, relation, to_id, source_dream_id, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(ev.id, 'involves', participant.id, sourceDreamId, now);
      }
      continue;
    }

    if (verb === 'NAME') {
      const [targetName, alias] = args;
      const target = findNode(db, targetName);
      if (!target) {
        rejected.push({ line, reason: 'unknown_node' });
        continue;
      }
      let aliases = [];
      try { aliases = JSON.parse(target.aliases_json || '[]'); } catch { aliases = []; }
      if (!aliases.some(a => a.toLowerCase() === alias.toLowerCase())) {
        aliases.push(alias);
        db.prepare('UPDATE imagination_nodes SET aliases_json = ? WHERE id = ?')
          .run(JSON.stringify(aliases), target.id);
        applied.push(line);
      }
    }
  }

  return { applied, rejected };
}

/**
 * Select a bounded subset of the imagination world within a token budget.
 * Keeps prompt costs fixed even as the world grows across dozens of dreams.
 */
export function selectImaginationContext({ tokenBudget = 900, focusIds = null, db = getDb() } = {}) {
  ensureImaginationTables(db);
  const allNodes = db.prepare('SELECT * FROM imagination_nodes ORDER BY id DESC').all();
  const allEdges = db.prepare('SELECT * FROM imagination_edges ORDER BY id ASC').all();
  const allConstraints = db.prepare('SELECT * FROM imagination_constraints ORDER BY id ASC').all();

  const charBudget = Math.max(200, tokenBudget * CHARS_PER_TOKEN);
  const focusSet = focusIds ? new Set(focusIds) : null;
  const ordered = focusSet
    ? [...allNodes.filter(n => focusSet.has(n.id)), ...allNodes.filter(n => !focusSet.has(n.id))]
    : allNodes;

  const selectedNodes = [];
  const selectedIds = new Set();
  let usedChars = 60; // headers

  for (const node of ordered) {
    const lineLen = node.name.length + node.type.length + 12;
    if (usedChars + lineLen > charBudget && selectedNodes.length > 0) break;
    selectedNodes.push(node);
    selectedIds.add(node.id);
    usedChars += lineLen;
  }

  const byId = new Map(selectedNodes.map(n => [n.id, n]));
  const edges = [];
  for (const edge of allEdges) {
    if (!selectedIds.has(edge.from_id) || !selectedIds.has(edge.to_id)) continue;
    const fromName = byId.get(edge.from_id).name;
    const toName = byId.get(edge.to_id).name;
    const lineLen = fromName.length + edge.relation.length + toName.length + 10;
    if (usedChars + lineLen > charBudget) break;
    edges.push({ ...edge, fromName, toName });
    usedChars += lineLen;
  }

  const constraints = [];
  for (const c of allConstraints) {
    if (!selectedIds.has(c.target_id)) continue;
    const targetName = byId.get(c.target_id).name;
    const lineLen = targetName.length + c.rule.length + c.value.length + 10;
    if (usedChars + lineLen > charBudget) break;
    constraints.push({ ...c, targetName });
    usedChars += lineLen;
  }

  return {
    nodes: selectedNodes,
    edges,
    constraints,
    totalNodes: allNodes.length,
    truncated: selectedNodes.length < allNodes.length,
  };
}

/** Render a selected imagination context in AISF pipe notation (display only). */
export function renderImaginationRecord(selection) {
  if (!selection?.nodes?.length) return '(The imagination world is currently empty.)';
  const lines = ['# NODES'];
  for (const n of [...selection.nodes].sort((a, b) => a.name.localeCompare(b.name))) {
    let aliases = [];
    try { aliases = JSON.parse(n.aliases_json || '[]'); } catch { aliases = []; }
    const aka = aliases.length ? ` [aka: ${aliases.join('; ')}]` : '';
    const desc = n.details ? ` — ${n.details}` : '';
    lines.push(`- ${n.name} (${n.type})${aka}${desc}`);
  }
  if (selection.edges?.length) {
    lines.push('', '# EDGES');
    for (const e of selection.edges) lines.push(`- ${e.fromName} | ${e.relation} | ${e.toName}`);
  }
  if (selection.constraints?.length) {
    lines.push('', '# CONSTRAINTS');
    for (const c of selection.constraints) lines.push(`- ${c.targetName} | ${c.rule} | ${c.value}`);
  }
  return lines.join('\n');
}

function appendLog(dataDir, entry) {
  if (!dataDir) return;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const logPath = path.join(dataDir, 'imagination.log.txt');
    const block = [
      `=== ${entry.timestamp} | ${entry.kind}${entry.dreamId ? ` | dream #${entry.dreamId}` : ''} ===`,
      entry.raw || '(empty)',
      `-- applied (${entry.applied.length}): ${entry.applied.join(' ; ') || 'none'}`,
      `-- rejected (${entry.rejected.length}): ${entry.rejected.map(r => `${r.line} [${r.reason}]`).join(' ; ') || 'none'}`,
      '',
    ].join('\n');
    fs.appendFileSync(logPath, block, 'utf8');
  } catch { /* logging must not crash the sleep loop */ }
}

const AISF_INSTRUCTIONS = [
  'The record above is DISPLAYED using pipes, like: - Fifth Boss | leads | Tiny Brass Band',
  'You do NOT write changes that way.',
  'Write one mutation per line using ONLY these forms (no prose, no numbering, no parentheses inside names):',
  '  CREATE(<place|character|artifact|event>, <name>)',
  '  DESCRIBE(<target>, <vivid sensory details, appearance, vibe, role, or what happened there>)',
  '  RELATE(<subject>, <relation>, <object>)',
  '  CONSTRAIN(<target>, <rule>, <value>)',
  '  OCCUR(<event>, <participant>)',
  '  NAME(<target>, <alias>)',
  'Classification rules:',
  '- place: rooms, buildings, landscapes, or environments ONLY (never furniture like tables, desks, or counters).',
  '- character: free-roaming cast (people, bosses, voices, living/speaking objects) who visit or act in places rather than belonging to one.',
  '- artifact: props, furniture, tools, banners, objects.',
  '- event: specific happenings or scene beats.',
  'Create as many nodes as the dream warrants, as long as EVERY node you create is rich and detailed enough (with DESCRIBE, CONSTRAIN, and RELATE) to build upon in future dreams.',
  'Do not invent connections between unrelated dreams unless the dream itself or a natural creative echo suggests it.',
].join('\n');

/** Extend Steve's imagination world from one dream using the AISF grammar. */
export async function extendImaginationFromDream(dream, config = getOpenAiConfig(), { dataDir = DATA_DIR, db = getDb() } = {}) {
  if (!config) throw new Error('Configure Steve’s GPT connection before updating imagination.');
  ensureImaginationTables(db);
  const context = selectImaginationContext({ tokenBudget: 900, db });
  const record = renderImaginationRecord(context);
  const completion = await callOpenAiChat({
    messages: [
      {
        role: 'system',
        content: [
          'You are maintaining Steve’s persistent Imagination world from his dreams.',
          'This world is fictional dream-space, separate from real-world facts.',
          AISF_INSTRUCTIONS,
        ].join('\n\n'),
      },
      {
        role: 'user',
        content: [
          'CURRENT IMAGINATION RECORD (display only):',
          record,
          '',
          `NEW DREAM (#${dream.id}${dream.title ? ` — ${dream.title}` : ''}):`,
          dream.summary,
          '',
          'Emit AISF mutations to add new places, inhabitants, artifacts, events, dream-rules, or connections from this dream:',
        ].join('\n'),
      },
    ],
    maxTokens: 4000, timeoutMs: TIMEOUT_MS, enableThinking: false, json: false,
  }, config);

  const raw = String(completion.content || '');
  const result = applyAisfMutations(raw, { sourceDreamId: dream.id ?? null, db });
  appendLog(dataDir, {
    timestamp: new Date().toISOString(),
    kind: 'dream_extend',
    dreamId: dream.id ?? null,
    raw,
    applied: result.applied,
    rejected: result.rejected,
  });
  return { ...result, raw };
}

/** Seed Steve's imagination from all existing dreams without forcing one coherent geography. */
export async function seedImaginationFromDreams({ dataDir = DATA_DIR, db = getDb(), config = getOpenAiConfig(), reset = false } = {}) {
  if (seedInFlight) return { busy: true, seeded: 0 };
  if (!config) throw new Error('Configure Steve’s GPT connection before seeding imagination.');
  ensureImaginationTables(db);
  if (reset) {
    db.exec('DELETE FROM imagination_edges; DELETE FROM imagination_constraints; DELETE FROM imagination_nodes;');
    if (dataDir) {
      try {
        const logPath = path.join(dataDir, 'imagination.log.txt');
        if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
      } catch { /* ignore */ }
    }
  }
  const dreams = db.prepare('SELECT id, title, summary FROM dreams ORDER BY id ASC').all();
  if (!dreams.length) return { seeded: 0, applied: 0, rejected: 0 };

  seedInFlight = true;
  let totalApplied = 0;
  let totalRejected = 0;
  try {
    for (const dream of dreams) {
      const res = await extendImaginationFromDream(dream, config, { dataDir, db });
      totalApplied += res.applied.length;
      totalRejected += res.rejected.length;
    }
    return { seeded: dreams.length, applied: totalApplied, rejected: totalRejected };
  } finally {
    seedInFlight = false;
  }
}

/** Return the filesystem path for a node's anchor PNG image. */
export function anchorImagePath(nodeId, dataDir = DATA_DIR) {
  return path.join(dataDir, 'imagination', 'anchors', `${Number(nodeId)}.png`);
}

function connectedNeighbors(db, nodeId, types) {
  const rows = db.prepare(`
    SELECT n.id, n.type, n.name, n.details, e.relation, e.from_id, e.to_id
    FROM imagination_edges e
    JOIN imagination_nodes n ON n.id = CASE WHEN e.from_id = ? THEN e.to_id ELSE e.from_id END
    WHERE e.from_id = ? OR e.to_id = ?
  `).all(nodeId, nodeId, nodeId);
  const seen = new Set();
  return rows.filter(r => {
    if (seen.has(r.id) || (types && !types.includes(r.type))) return false;
    seen.add(r.id);
    return true;
  });
}

function buildAnchorPrompt(node, constraints, neighbors = []) {
  const rules = constraints.map(c => `${c.rule}: ${c.value}`).join('; ');
  const framing = node.type === 'place'
    ? 'Wide establishing environment reference shot, no extra characters unless described.'
    : node.type === 'character'
      ? 'Clear character reference sheet pose centered on a soft, uncluttered background.'
      : node.type === 'artifact'
        ? 'Isolated object/prop reference centered on a soft, uncluttered background.'
        : 'Key scene beat illustration.';
  const itemsText = neighbors.length
    ? `${node.type === 'place' ? 'Key props and features inside' : 'Signature gear/items'}: ${neighbors.map(n => n.details ? `${n.name} (${n.details})` : n.name).join('; ')}.`
    : '';
  return [
    `${HOUSE_STYLE}.`,
    `Reference anchor for ${node.type} "${node.name}".`,
    node.details ? `Details: ${node.details}.` : '',
    itemsText,
    rules ? `Traits/rules: ${rules}.` : '',
    framing,
    'No watermarks or UI chrome.',
  ].filter(Boolean).join(' ');
}

/** Generate and save a uniform anchor image for an Imagination node using the OpenAI image model. */
export async function paintImaginationAnchor(nodeId, { dataDir = DATA_DIR, db = getDb(), config = getOpenAiConfig() } = {}) {
  if (!config) throw new Error('Configure Steve’s OpenAI connection before painting anchor images.');
  ensureImaginationTables(db);
  const id = Number(nodeId);
  const node = db.prepare('SELECT * FROM imagination_nodes WHERE id = ?').get(id);
  if (!node) throw new Error('Imagination node not found.');
  const constraints = db.prepare('SELECT rule, value FROM imagination_constraints WHERE target_id = ?').all(id);
  const neighborTypes = node.type === 'place' ? ['artifact'] : node.type === 'character' ? ['artifact'] : null;
  const neighbors = neighborTypes ? connectedNeighbors(db, id, neighborTypes).slice(0, 6) : [];
  const prompt = buildAnchorPrompt(node, constraints, neighbors);
  const bytes = await generateDreamImage(prompt, config);
  const outPath = anchorImagePath(id, dataDir);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, bytes);
  const anchorUrl = `/api/imagination/anchors/${id}`;
  db.prepare('UPDATE imagination_nodes SET anchor_image = ? WHERE id = ?').run(anchorUrl, id);
  return { nodeId: id, anchorUrl: `${anchorUrl}?v=${Date.now()}`, prompt, path: outPath };
}

/** Return the full imagination graph + recent verbatim log tail for the cockpit/API. */
export function getImaginationSnapshot({ dataDir = DATA_DIR, db = getDb(), tokenBudget = 900 } = {}) {
  ensureImaginationTables(db);
  const nodes = db.prepare('SELECT * FROM imagination_nodes ORDER BY id ASC').all().map(row => {
    let aliases = [];
    try { aliases = JSON.parse(row.aliases_json || '[]'); } catch { aliases = []; }
    const hasFile = dataDir ? fs.existsSync(anchorImagePath(row.id, dataDir)) : false;
    const anchorUrl = row.anchor_image || (hasFile ? `/api/imagination/anchors/${row.id}` : '');
    return { id: row.id, type: row.type, name: row.name, details: row.details || '', anchorUrl, aliases, sourceDreamId: row.source_dream_id, createdAt: row.created_at };
  });
  const edges = db.prepare('SELECT * FROM imagination_edges ORDER BY id ASC').all().map(row => ({
    id: row.id, from: row.from_id, relation: row.relation, to: row.to_id, sourceDreamId: row.source_dream_id, createdAt: row.created_at,
  }));
  const constraints = db.prepare('SELECT * FROM imagination_constraints ORDER BY id ASC').all().map(row => ({
    id: row.id, targetId: row.target_id, rule: row.rule, value: row.value, sourceDreamId: row.source_dream_id, createdAt: row.created_at,
  }));
  const selection = selectImaginationContext({ tokenBudget, db });
  let recentLog = '';
  if (dataDir) {
    try {
      const logPath = path.join(dataDir, 'imagination.log.txt');
      if (fs.existsSync(logPath)) {
        const text = fs.readFileSync(logPath, 'utf8');
        recentLog = text.slice(-4000);
      }
    } catch { /* ignore */ }
  }
  return {
    nodes,
    edges,
    constraints,
    rendered: renderImaginationRecord(selection),
    totalNodes: selection.totalNodes,
    truncated: selection.truncated,
    seeding: seedInFlight,
    recentLog,
  };
}
