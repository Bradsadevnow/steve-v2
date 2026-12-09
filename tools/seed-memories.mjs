#!/usr/bin/env node
// Loads a seed file of memories into Steve (ROADMAP P4-01).
//
//   node tools/seed-memories.mjs data/seed/user-seed.json            snapshot, then load
//   node tools/seed-memories.mjs data/seed/user-seed.json --check    validate only, write nothing
//
// A seed file has "about" ("user" or "steve"), "moods" (named six-emotion presets) and "entries"
// ({ key, fact, category, mood or affect, moods? (extra stamps), confidence? }). Every entry goes through admitFact, the
// one writer chat extraction uses, so seeds look like any other memory: same keys, categories,
// dedupe and supersede rules. Seeds are marked source_scope 'seed' (or the file's "source", e.g. 'archive') (and provenance 'seeded' for
// the user), have no source turns, and carry the mood given here as their mood stamp.
// Loading again after editing the file restamps seeds already there with their new mood and confidence
// (only rows with that source_scope; a memory from chat is never changed).
// Undo: restore the "before-seed" snapshot from the Memory tab, or retire rows WHERE source_scope = 'seed' (or the file's source).
import fs from 'node:fs';
import path from 'node:path';
import { EMOTION_KEYS } from '../server/affect.mjs';
import { DATA_DIR, admitFact, getDb } from '../server/memory.mjs';
import { refreshMemoryIndex } from '../server/memory-recall.mjs';
import { takeSnapshot } from '../server/memory-snapshots.mjs';

const CATEGORIES = {
  user: ['preference', 'project', 'person', 'goal', 'general'],
  steve: ['preference', 'opinion', 'experience', 'creative', 'mistake', 'tendency'],
};

const [file, ...flags] = process.argv.slice(2);
if (!file) { console.error('Usage: node tools/seed-memories.mjs <seed.json> [--check]'); process.exit(2); }
const seed = JSON.parse(fs.readFileSync(file, 'utf8'));
const about = seed.about;
if (!CATEGORIES[about]) throw new Error('"about" must be "user" or "steve".');
// "source" marks where the set came from: 'seed' (default) or e.g. 'archive' for Steve's archive reading.
const scope = seed.source ?? 'seed';
if (!/^[a-z_]{1,32}$/.test(scope)) throw new Error('"source" must be a short snake_case word.');

const problems = [];
const keys = new Set();
const entries = (seed.entries || []).map((entry, index) => {
  const where = `#${index + 1} ${entry.key || '(no key)'}`;
  const affect = entry.affect || seed.moods?.[entry.mood];
  if (!/^[a-z0-9_.-]{1,64}$/.test(entry.key || '')) problems.push(`${where}: key must be snake_case, 64 characters at most`);
  if (keys.has(entry.key)) problems.push(`${where}: duplicate key`);
  keys.add(entry.key);
  if (!String(entry.fact || '').trim()) problems.push(`${where}: no fact`);
  if (!CATEGORIES[about].includes(entry.category)) problems.push(`${where}: category must be one of ${CATEGORIES[about].join(', ')}`);
  if (!affect) problems.push(`${where}: unknown mood "${entry.mood}"`);
  else if (!EMOTION_KEYS.every(key => Number.isFinite(affect[key]) && affect[key] >= 0 && affect[key] <= 1)) {
    problems.push(`${where}: a mood needs all six emotions between 0 and 1`);
  }
  // Extra mood stamps (a memory folded from several picks keeps every feeling), stored in moods_json like merges.
  const moods = Array.isArray(entry.moods) ? entry.moods : [];
  if (moods.some(mood => !EMOTION_KEYS.every(key => Number.isFinite(mood?.[key]) && mood[key] >= 0 && mood[key] <= 1))) {
    problems.push(`${where}: each extra mood needs all six emotions between 0 and 1`);
  }
  return { ...entry, affect, moods };
});
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${entries.length} ${about} entries look right.`);
if (flags.includes('--check')) process.exit(0);

const db = getDb();
const snapshot = takeSnapshot({ dataDir: DATA_DIR, db, label: `before-seed-${path.basename(file, '.json')}` });
console.log(`Snapshot: ${snapshot.name ?? snapshot}`);

let added = 0, already = 0, replaced = 0, restamped = 0;
const restamp = db.prepare(`UPDATE ltm_facts SET affect_json = ?, confidence = ?
  WHERE id = ? AND source_scope = ? AND (affect_json IS NOT ? OR confidence <> ?)`);
const stampMoods = db.prepare('UPDATE ltm_facts SET moods_json = ? WHERE id = ? AND source_scope = ?');
const moodsJson = moods => (moods.length ? JSON.stringify(moods.map(mood => Object.fromEntries(EMOTION_KEYS.map(key => [key, mood[key]])))) : null);
db.exec('BEGIN');
try {
  for (const entry of entries) {
    const before = db.prepare('SELECT MAX(id) AS id FROM ltm_facts').get().id ?? 0;
    const saved = admitFact({
      key: entry.key, fact: entry.fact, category: entry.category,
      provenance: about === 'steve' ? 'steve_self' : 'seeded',
      confidence: entry.confidence ?? 0.8, sourceScope: scope, affect: entry.affect,
    });
    if (!saved) throw new Error(`Could not save ${entry.key}.`);
    stampMoods.run(moodsJson(entry.moods), saved.id, scope);
    if (saved.id > before) { added++; if (saved.supersededIds?.length) replaced++; continue; }
    already++;
    const affect = JSON.stringify(Object.fromEntries(EMOTION_KEYS.map(key => [key, entry.affect[key]])));
    const confidence = entry.confidence ?? 0.8;
    restamped += Number(restamp.run(affect, confidence, saved.id, scope, affect, confidence).changes);
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
console.log(`Added ${added} (${replaced} replaced an older memory with the same key), ${already} were already there (${restamped} restamped with a new mood).`);

console.log('Indexing for meaning search…');
await refreshMemoryIndex();
const missing = db.prepare(`SELECT COUNT(*) AS n FROM ltm_facts f LEFT JOIN memory_vectors v ON v.memory_id = f.id
  WHERE f.generation = 2 AND f.status = 'active' AND v.memory_id IS NULL`).get().n;
console.log(missing ? `${missing} memories still have no meaning index; Steve fills them in on his next start.` : 'Every memory is indexed.');
