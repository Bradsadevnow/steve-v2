#!/usr/bin/env node
// Loads a file of imagination pieces (places, characters, artifacts) into Steve's world.
//
//   node tools/seed-imagination.mjs data/archive-read/imagination-keep.json          snapshot, then load
//   node tools/seed-imagination.mjs data/archive-read/imagination-keep.json --check  validate only, write nothing
//
// A file has "source" (e.g. 'archive') and "entries": { name, type, lore, sheet?, folded? }. Each new piece gets its lore
// as details, its sheet, the names it was merged from as aliases, and a revision row (kind 'seed', source = the file's
// source) that marks where it came from. A name or alias already in the world is skipped, never overwritten.
// A piece whose lore or sheet names another piece gets a plain "connected to" link to it.
// Mood stamps stay in the file: world pieces have no mood.
// Undo: restore the "before-seed-…" snapshot, or delete the nodes with a 'seed' revision from that source (and their links).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, getDb } from '../server/memory.mjs';
import { IMAGINATION_TYPES, SHEET_SECTIONS, cleanName, ensureImaginationTables } from '../server/imagination.mjs';
import { takeSnapshot } from '../server/memory-snapshots.mjs';

const SECTION_CHARS = 400;
const LORE_CHARS = 800;
const LINK = 'connected to';
const SHORT_NAME = 6; // shorter names ("Craig", "Latch") link only when written with the same capitals, so ordinary words don't match
const clip = (text, max) => { const flat = String(text || '').replace(/\s+/gu, ' ').trim(); return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat; };
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Check a file's entries: { entries (cleaned), problems }. */
export function checkPieces(entries) {
  const problems = [];
  const names = new Set();
  const cleaned = (entries || []).map((entry, index) => {
    const name = cleanName(entry?.name);
    const where = `#${index + 1} ${name || '(no name)'}`;
    if (!name) problems.push(`${where}: no name`);
    else if (names.has(name.toLowerCase())) problems.push(`${where}: duplicate name`);
    names.add(name.toLowerCase());
    if (!IMAGINATION_TYPES.includes(entry?.type)) problems.push(`${where}: type must be one of ${IMAGINATION_TYPES.join(', ')}`);
    if (!clip(entry?.lore, LORE_CHARS)) problems.push(`${where}: no lore`);
    const keys = (SHEET_SECTIONS[entry?.type] || []).map(([key]) => key);
    const sheet = {};
    for (const [key, value] of Object.entries(entry?.sheet || {})) {
      if (!keys.includes(key)) problems.push(`${where}: unknown sheet section "${key}"`);
      else if (clip(value, SECTION_CHARS)) sheet[key] = clip(value, SECTION_CHARS);
    }
    const aliases = [...new Set((entry?.folded || []).map(cleanName).filter(alias => alias && alias.toLowerCase() !== name.toLowerCase()))];
    return { name, type: entry?.type, lore: clip(entry?.lore, LORE_CHARS), sheet, aliases };
  });
  return { entries: cleaned, problems };
}

/** Add pieces to the world. Returns { added, skipped: [names], aliasesDropped, links }. Run inside a transaction. */
export function addPieces(pieces, { db, source, now = new Date().toISOString() }) {
  ensureImaginationTables(db);
  const taken = new Set();
  for (const row of db.prepare('SELECT name, aliases_json FROM imagination_nodes').all()) {
    taken.add(row.name.toLowerCase());
    try { for (const alias of JSON.parse(row.aliases_json || '[]')) taken.add(String(alias).toLowerCase()); } catch { /* bad aliases are ignored */ }
  }
  const insert = db.prepare('INSERT INTO imagination_nodes (type, name, details, sheet_json, aliases_json, source_dream_id, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)');
  const revision = db.prepare("INSERT INTO imagination_revisions (node_id, kind, new_details, source, created_at) VALUES (?, 'seed', ?, ?, ?)");
  const added = [];
  const skipped = [];
  let aliasesDropped = 0;
  for (const piece of pieces) {
    if (taken.has(piece.name.toLowerCase())) { skipped.push(piece.name); continue; }
    const aliases = piece.aliases.filter(alias => !taken.has(alias.toLowerCase()) && !pieces.some(other => other !== piece && other.name.toLowerCase() === alias.toLowerCase()));
    aliasesDropped += piece.aliases.length - aliases.length;
    const id = Number(insert.run(piece.type, piece.name, piece.lore, JSON.stringify(piece.sheet), JSON.stringify(aliases), now).lastInsertRowid);
    revision.run(id, piece.lore, source, now);
    [piece.name, ...aliases].forEach(name => taken.add(name.toLowerCase()));
    added.push({ ...piece, id });
  }
  // Links: a new piece whose words name another piece (new or already in the world).
  const nodes = db.prepare('SELECT id, name FROM imagination_nodes').all().filter(node => node.name.length >= 3);
  const link = db.prepare('INSERT OR IGNORE INTO imagination_edges (from_id, relation, to_id, source_dream_id, created_at) VALUES (?, ?, ?, NULL, ?)');
  let links = 0;
  for (const piece of added) {
    const text = `${piece.lore} ${Object.values(piece.sheet).join(' ')}`;
    for (const node of nodes) {
      if (node.id === piece.id || !new RegExp(`(^|[^\\p{L}\\p{N}])${escape(node.name)}($|[^\\p{L}\\p{N}])`, node.name.length < SHORT_NAME ? 'u' : 'iu').test(text)) continue;
      links += Number(link.run(piece.id, LINK, node.id, now).changes);
    }
  }
  return { added: added.length, skipped, aliasesDropped, links };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) { console.error('Usage: node tools/seed-imagination.mjs <pieces.json> [--check]'); process.exit(2); }
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const source = doc.source ?? 'seed';
  if (!/^[a-z_]{1,32}$/.test(source)) throw new Error('"source" must be a short snake_case word.');
  const { entries, problems } = checkPieces(doc.entries);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  const counts = entries.reduce((all, entry) => ({ ...all, [entry.type]: (all[entry.type] || 0) + 1 }), {});
  console.log(`${entries.length} pieces look right (${Object.entries(counts).map(([type, n]) => `${n} ${type}s`).join(', ')}).`);
  if (flags.includes('--check')) process.exit(0);
  const db = getDb();
  const snapshot = takeSnapshot({ dataDir: DATA_DIR, db, label: `before-seed-${path.basename(file, '.json')}` });
  console.log(`Snapshot: ${snapshot.name}`);
  db.exec('BEGIN');
  let result;
  try {
    result = addPieces(entries, { db, source });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  console.log(`Added ${result.added} to Steve's world with ${result.links} links.${result.skipped.length ? ` Skipped ${result.skipped.length} already there: ${result.skipped.join(', ')}.` : ''}${result.aliasesDropped ? ` ${result.aliasesDropped} old names were already taken and were not kept as aliases.` : ''}`);
}
