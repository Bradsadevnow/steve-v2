#!/usr/bin/env node
// Recall probe: tests how Steve's memory comes back in real chat turns, on a throwaway copy of him.
//
//   node --env-file-if-exists=.env.local tools/recall-probe.mjs                 every probe once
//   node --env-file-if-exists=.env.local tools/recall-probe.mjs --runs 10       ten rounds, for a baseline
//   node --env-file-if-exists=.env.local tools/recall-probe.mjs --only direct,negative
//   node tools/recall-probe.mjs --report data/recall-probe/runs/<file>.json     print a saved run again
//
// Steve's real data is only read: his database is copied with VACUUM INTO, and every probe runs on a fresh copy
// of it in a scratch folder, served by a second server on port 3747. A fresh copy per probe means one probe's
// recall (recently used memories score lower) never changes another's. Probes, with Steve's memories in their
// patterns, live in data/recall-probe/probes.json (git-ignored); results go to data/recall-probe/runs/.
// A probe may set a mood (written into the copy as his latest mood), patterns that must be recalled or appear
// in the reply, "linked" (a memory must come through an approved link), "quiet" (a negative control: count what
// comes back) or "compareWith" (another probe with the same message, to see how mood changes recall).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const OUT = path.join(DATA, 'recall-probe');
const SIX = ['joy', 'sadness', 'anger', 'anxiety', 'excitement', 'curiosity'];
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
// --port runs a second probe beside the first; --ref runs the server code from a git commit (to compare a change
// against what came before), with everything else from the working tree.
const PORT = Number(option('--port', '3747'));
const REF = option('--ref', null);
const COPY = path.join(os.tmpdir(), `steve-recall-probe-${PORT}`);

/** Grade one probe's turn: { pass, checks: [{ what, ok }] }. */
export function grade(probe, { recalled, reply }) {
  const has = (texts, pattern) => texts.some(text => new RegExp(pattern, 'iu').test(text || ''));
  const checks = [
    ...(probe.recall || []).map(pattern => ({ what: `recalls /${pattern}/`, ok: has(recalled.map(m => m.text), pattern) })),
    ...(probe.reply || []).map(pattern => ({ what: `says /${pattern}/`, ok: has([reply], pattern) })),
    ...(probe.linked ? [{ what: 'a linked memory comes along', ok: recalled.some(m => m.bucket === 'linked') }] : []),
  ];
  return { pass: checks.every(check => check.ok), checks };
}

/** Summarize rounds of results per probe. */
export function summarize(probes, rounds) {
  return probes.map(probe => {
    const results = rounds.map(round => round.find(result => result.id === probe.id)).filter(Boolean);
    const ok = results.filter(result => !result.error);
    const counts = new Map();
    for (const result of ok) for (const memory of result.recalled) counts.set(memory.id, { text: memory.text, n: (counts.get(memory.id)?.n || 0) + 1 });
    const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([id, { text, n }]) => ({ id, n, text }));
    const checks = {};
    for (const result of ok) for (const check of result.grade.checks) checks[check.what] = (checks[check.what] || 0) + (check.ok ? 1 : 0);
    return {
      id: probe.id, test: probe.test, runs: results.length, errors: results.length - ok.length,
      passed: ok.filter(result => result.grade.pass).length, checks,
      recalledAvg: ok.length ? Number((ok.reduce((n, r) => n + r.recalled.length, 0) / ok.length).toFixed(1)) : 0,
      top,
    };
  });
}

function printReport(probes, rounds) {
  const summary = summarize(probes, rounds);
  const byId = new Map(summary.map(item => [item.id, item]));
  for (const item of summary) {
    const probe = probes.find(p => p.id === item.id);
    const graded = Object.keys(item.checks).length;
    console.log(`\n${item.test} · ${item.id}${probe.mood ? ` (mood: ${probe.mood})` : ''}: ${graded ? `${item.passed}/${item.runs - item.errors} passed` : 'not graded'}${item.errors ? `, ${item.errors} errors` : ''}, ${item.recalledAvg} memories recalled on average`);
    console.log(`  "${probe.message}"`);
    for (const [what, n] of Object.entries(item.checks)) console.log(`  ${what}: ${n}/${item.runs - item.errors}`);
    for (const memory of item.top) console.log(`  ${String(memory.n).padStart(2)}× ${(memory.text || `#${memory.id}`).slice(0, 110)}`);
    if (probe.compareWith && byId.has(probe.compareWith) && probe.id < probe.compareWith) {
      const a = new Set(item.top.map(m => m.id));
      const b = byId.get(probe.compareWith).top.map(m => m.id);
      console.log(`  Top memories shared with ${probe.compareWith}: ${b.filter(id => a.has(id)).length} of ${Math.max(a.size, b.length)}`);
    }
  }
}

// The copy links to the real node_modules and embedding model. Remove those links on their own (never their
// contents) before the copy folder is deleted.
const LINKS = [path.join(COPY, 'node_modules'), path.join(COPY, 'data', 'embedding-model')];
function removeCopy() {
  for (const link of LINKS) {
    let stat = null;
    try { stat = fs.lstatSync(link); } catch { continue; }
    if (!stat.isSymbolicLink()) throw new Error(`${link} is not a link; refusing to delete the copy.`);
    try { fs.unlinkSync(link); } catch { fs.rmdirSync(link); }
  }
  fs.rmSync(COPY, { recursive: true, force: true });
}

function makeCopy() {
  removeCopy();
  fs.mkdirSync(path.join(COPY, 'data'), { recursive: true });
  for (const dir of ['server', 'public', 'content']) fs.cpSync(path.join(ROOT, dir), path.join(COPY, dir), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(COPY, 'package.json'));
  if (REF) {
    fs.rmSync(path.join(COPY, 'server'), { recursive: true, force: true });
    const tar = path.join(COPY, 'server.tar');
    execFileSync('git', ['archive', '--format=tar', '-o', tar, REF, 'server'], { cwd: ROOT });
    execFileSync('tar', ['-xf', 'server.tar'], { cwd: COPY }); // relative: tar reads "C:" as a remote host
    fs.rmSync(tar);
  }
  for (const file of ['identity_context_v2.md', 'identity_context.md', 'identity_anchors.json', 'llm_config.json']) {
    if (fs.existsSync(path.join(DATA, file))) fs.copyFileSync(path.join(DATA, file), path.join(COPY, 'data', file));
  }
  // Big read-only things are linked, not copied.
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(COPY, 'node_modules'), 'junction');
  fs.symlinkSync(path.join(DATA, 'embedding-model'), path.join(COPY, 'data', 'embedding-model'), 'junction');
  const real = new DatabaseSync(path.join(DATA, 'steve.db'), { readOnly: true });
  real.exec(`VACUUM INTO '${path.join(COPY, 'template.db').replaceAll("'", "''")}'`);
  real.close();
}

function freshDatabase(mood) {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(path.join(COPY, 'data', `steve.db${suffix}`), { force: true });
  fs.copyFileSync(path.join(COPY, 'template.db'), path.join(COPY, 'data', 'steve.db'));
  if (!mood) return;
  const db = new DatabaseSync(path.join(COPY, 'data', 'steve.db'));
  db.prepare(`INSERT INTO affect_events (kind, cause, delta_json, resulting_state_json, created_at, source_turn_ids, activity_refs_json, source_scope)
    VALUES ('signal.shift', 'recall_probe', '{}', ?, ?, '[]', '[]', 'turns')`).run(JSON.stringify(mood), new Date().toISOString());
  db.close();
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server/index.mjs'], { cwd: COPY, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`The copy server did not start.\n${log.slice(-800)}`)); }, 60_000);
    const listen = chunk => {
      log += chunk;
      if (log.includes('server listening')) { clearTimeout(timer); resolve(child); }
    };
    child.stdout.on('data', listen);
    child.stderr.on('data', listen);
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`The copy server exited (${code}).\n${log.slice(-800)}`)); });
  });
}

const stopServer = child => new Promise(resolve => { child.removeAllListeners('exit'); child.once('exit', resolve); child.kill(); setTimeout(resolve, 5000); });

async function runProbe(probe, moods) {
  const mood = typeof probe.mood === 'string' ? moods[probe.mood] : probe.mood;
  if (probe.mood && !SIX.every(key => Number.isFinite(mood?.[key]))) throw new Error(`Probe ${probe.id}: unknown mood.`);
  freshDatabase(mood);
  const server = await startServer();
  try {
    const base = `http://127.0.0.1:${PORT}`;
    // The copy starts in the middle of Steve's last real conversation, and recall also searches his last reply.
    // Each probe opens a fresh chat unless it asks to carry on (binning the exchange on the copy only).
    if (!probe.carryOver) {
      const cleared = await (await fetch(`${base}/api/chat/clear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ disposition: 'binned' }) })).json();
      if (!cleared.ok) throw new Error(`Could not open a fresh chat on the copy: ${cleared.error}`);
    }
    const response = await fetch(`${base}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: probe.message }) });
    const turn = await response.json();
    if (!turn.ok) throw new Error(turn.error || `Chat failed (${response.status}).`);
    const detail = await (await fetch(`${base}/api/behavior/${turn.traceId}`)).json();
    const recall = detail.events?.find(event => event.kind === 'recall')?.data || {};
    const recalled = (recall.selected || []).map(item => ({ id: item.id, text: item.text, bucket: item.bucket, score: item.score,
      similarity: item.similarity, matchedWords: item.matchedWords, moodMatch: item.moodMatch }));
    const reply = turn.response || '';
    return { id: probe.id, mood: probe.mood || null, reply, recalled, candidates: recall.candidates, strategy: recall.strategy,
      keywords: recall.keywords, skipped: (recall.skipped || []).map(item => ({ id: item.id, text: item.text, reason: item.reason })),
      grade: grade(probe, { recalled, reply }) };
  } finally {
    await stopServer(server);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = option('--probes', path.join(OUT, 'probes.json'));
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  const only = option('--only', '')?.split(',').filter(Boolean);
  const probes = spec.probes.filter(probe => !only?.length || only.includes(probe.id));
  if (args.includes('--report')) {
    const saved = JSON.parse(fs.readFileSync(option('--report'), 'utf8'));
    printReport(probes, saved.rounds);
    process.exit(0);
  }
  if (!process.env.STEVE_OPENAI_API_KEY) throw new Error('No STEVE_OPENAI_API_KEY. Run with: node --env-file-if-exists=.env.local tools/recall-probe.mjs');
  const runs = Math.max(1, Number(option('--runs', '1')) || 1);
  console.log(`Copying Steve to ${COPY} (his real data is only read)…`);
  makeCopy();
  fs.mkdirSync(path.join(OUT, 'runs'), { recursive: true });
  const out = path.join(OUT, 'runs', `${new Date().toISOString().replace(/[:.]/gu, '-')}.json`);
  const rounds = [];
  for (let round = 1; round <= runs; round++) {
    const results = [];
    for (const probe of probes) {
      try {
        const result = await runProbe(probe, spec.moods || {});
        results.push(result);
        console.log(`  round ${round}/${runs} ${probe.id}: ${result.grade.checks.length ? (result.grade.pass ? 'pass' : 'FAIL') : 'logged'} · ${result.recalled.length} recalled · "${result.reply.replace(/\s+/gu, ' ').slice(0, 90)}…"`);
      } catch (error) {
        results.push({ id: probe.id, error: error.message });
        console.log(`  round ${round}/${runs} ${probe.id}: error ${error.message.split('\n')[0]}`);
      }
      fs.writeFileSync(out, `${JSON.stringify({ probes, rounds: [...rounds, results] }, null, 2)}\n`);
    }
    rounds.push(results);
  }
  printReport(probes, rounds);
  console.log(`\nSaved ${out}`);
  removeCopy();
}
