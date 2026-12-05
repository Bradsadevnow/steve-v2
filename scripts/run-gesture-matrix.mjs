import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gestureMatrix } from './gesture-matrix.mjs';
import { gestureComparison, scoreGestureComparison } from './gesture-comparison.mjs';
import { writeComparisonReview, writeGestureReview } from './gesture-results.mjs';
import { reactionCatalog, scheduleCues } from '../server/reactions.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const temp = realpathSync(os.tmpdir());
const workerCount = 3;
const active = new Map(reactionCatalog().cues.map(cue => [cue.id, cue]));
const compare = process.argv[2] === '--compare';
const fixture = compare ? gestureComparison : gestureMatrix;
const trialCount = Number((compare ? process.argv[3] : process.argv[2]) ?? fixture.length);
assert(Number.isInteger(trialCount) && trialCount >= 1 && trialCount <= fixture.length, `Choose 1–${fixture.length} trials.`);
assert(process.env.STEVE_OPENAI_API_KEY?.trim(), 'Load Steve’s configured OpenAI key before running the matrix.');

const variants = ['A', 'B', 'C'];
const matrix = compare ? fixture.slice(0, trialCount).flatMap((test, index) => variants.map((_, offset) => ({
  ...test, variant: variants[(index + offset) % variants.length],
}))) : fixture.slice(0, trialCount).map(test => {
  assert(test.expected.every(id => active.has(id)), `Matrix cue unavailable in ${test.id}`);
  const [first, second] = test.expected.map(id => active.get(id));
  const overlap = second ? first.regions.some(region => second.regions.includes(region)) : null;
  return { ...test, overlap };
});
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const output = path.join(repo, 'data', 'evaluations', 'gestures', timestamp);
mkdirSync(output, { recursive: true });
writeFileSync(path.join(output, 'matrix.json'), JSON.stringify(matrix, null, 2));
console.log(`Results: ${output}`);

const workspaces = [];
const rows = [];
const idsMatch = (cues, expected) => cues.length === expected.length && cues.every((cue, i) => cue.id === expected[i]);
const redact = message => String(message).replaceAll(process.env.STEVE_OPENAI_API_KEY.trim(), '[credential]');

async function createWorker() {
  const root = mkdtempSync(path.join(temp, 'steve-gesture-matrix-'));
  const worker = { root };
  workspaces.push(worker);
  cpSync(path.join(repo, 'server'), path.join(root, 'server'), { recursive: true });
  cpSync(path.join(repo, 'package.json'), path.join(root, 'package.json'));
  for (const dir of ['content', 'node_modules', 'public']) {
    symlinkSync(path.join(repo, dir), path.join(root, dir), process.platform === 'win32' ? 'junction' : 'dir');
  }
  const load = name => import(pathToFileURL(path.join(root, 'server', `${name}.mjs`)).href);
  const [{ runGovernedTurn }, { AFFECT_BASELINE, initAffect }, { getDb, recordAffectEvent }, { extractJsonProposal }, { getBehaviorDetail }] = await Promise.all([
    load('turn'), load('affect'), load('memory'), load('llm'), load('behavior'),
  ]);
  worker.db = getDb();
  return async test => {
    recordAffectEvent({ kind: 'signal.decay', cause: 'gesture_rehearsal_baseline', delta: {}, resultingState: AFFECT_BASELINE });
    initAffect();
    let scheduled = [];
    const result = await runGovernedTurn({
      message: test.prompt, sessionId: test.variant ? `${test.variant}-${test.id}` : test.id, thinking: false, onProgress() {},
      gestureVariant: test.variant,
      playPerformance(cues) { if (cues.length) scheduled = scheduleCues(cues); },
    });
    if (!result.ok) return { ...test, error: redact(result.error || 'Model request failed') };
    const detail = getBehaviorDetail(result.traceId);
    const gate = detail.events.findLast(event => event.kind === 'gate').data;
    const proposal = extractJsonProposal(result.receipt.rawModelOutput).parsed;
    const raw = Array.isArray(proposal?.cues) ? proposal.cues.map(cue => ({
      id: cue?.id, timing: cue?.timing, startMs: cue?.startMs,
    })) : [];
    const common = {
      ...test, model: detail.turn.model, promptVersion: detail.turn.promptVersion, raw, rejected: gate.rejectedCues,
      scheduled: scheduled.map(({ id, startMs, durationMs }) => ({ id, startMs, durationMs })),
      usage: detail.turn.usage, appraisalUsage: detail.turn.appraisalUsage, latencyMs: detail.turn.commitMs,
    };
    if (test.variant) return {
      ...common, dialogue: result.response, motion: scoreGestureComparison(test, scheduled),
      shifts: scheduled.filter(cue => cue.startMs > (gate.cues[cue.index]?.startMs ?? 0)).length,
    };
    const selection = idsMatch(raw, test.expected);
    const accepted = idsMatch(scheduled, test.expected) && !gate.rejectedCues.length;
    const chain = test.kind === 'chain';
    const secondStart = scheduled[0]?.startMs + scheduled[0]?.durationMs;
    const scheduledCorrectly = accepted && scheduled[0]?.startMs === 0 && (!chain || scheduled[1]?.startMs === secondStart);
    const intendedQueue = chain && selection && (raw[1]?.timing === 'then' || raw[1]?.startMs === secondStart);
    return {
      ...common, selection, accepted,
      scheduledCorrectly, intendedQueue: chain ? Boolean(intendedQueue) : null,
      exactPass: selection && scheduledCorrectly && (!chain || intendedQueue),
    };
  };
}

function record(row) {
  rows.push(row);
  appendFileSync(path.join(output, 'trials.jsonl'), `${JSON.stringify(row)}\n`);
  if (rows.length === 1 || rows.length % 10 === 0 || rows.length === matrix.length) {
    console.log(`${rows.length}/${matrix.length} completed${compare ? '' : ` (${rows.filter(row => row.exactPass).length} strict passes)`}`);
  }
}

function summarize(items) {
  return {
    trials: items.length,
    apiErrors: items.filter(item => item.error).length,
    exactSelections: items.filter(item => item.selection).length,
    acceptedSelections: items.filter(item => item.accepted).length,
    correctSchedules: items.filter(item => item.scheduledCorrectly).length,
    explicitQueues: items.filter(item => item.intendedQueue).length,
    schedulerCaught: items.filter(item => item.kind === 'chain' && item.scheduledCorrectly && !item.intendedQueue).length,
    strictPasses: items.filter(item => item.exactPass).length,
  };
}

function summarizeComparison(items) {
  const report = {};
  for (const kind of ['directed', 'conversation']) {
    const group = items.filter(row => row.kind === kind);
    const answered = group.filter(row => !row.error);
    report[kind] = {
      trials: group.length, apiErrors: group.length - answered.length,
      motionMatches: kind === 'directed' ? answered.filter(row => row.motion.matched).length : null,
      matchesWithRemovableCue: kind === 'directed' ? answered.filter(row => row.motion.removable.length).length : null,
      withCues: answered.filter(row => row.scheduled.length).length,
      repeatedCue: answered.filter(row => new Set(row.raw.map(cue => cue.id)).size < row.raw.length).length,
      schedulerShifted: answered.filter(row => row.shifts).length,
      gateRejections: answered.filter(row => row.rejected.length).length,
      compositionTokens: answered.reduce((total, row) => total + (row.usage?.total_tokens ?? 0), 0),
    };
  }
  return report;
}

try {
  const firstWorker = await createWorker();
  const pilot = await firstWorker(matrix[0]);
  record(pilot);
  if (pilot.error) throw new Error(`Pilot could not reach the model: ${pilot.error}`);
  const workers = [firstWorker];
  while (workers.length < Math.min(workerCount, matrix.length)) workers.push(await createWorker());
  let cursor = 1;
  await Promise.all(workers.map(async run => {
    while (cursor < matrix.length) {
      const test = matrix[cursor++];
      try { record(await run(test)); }
      catch (error) { record({ ...test, error: redact(error.message) }); }
    }
  }));
} catch (error) {
  console.error(redact(error.message));
  process.exitCode = 1;
} finally {
  const single = rows.filter(row => row.kind === 'single');
  const chain = rows.filter(row => row.kind === 'chain');
  const summary = compare ? {
    requestedTrials: matrix.length, models: [...new Set(rows.map(row => row.model).filter(Boolean))],
    variants: Object.fromEntries(variants.map(variant => [variant, summarizeComparison(rows.filter(row => row.variant === variant))])),
  } : {
    requestedTrials: matrix.length, models: [...new Set(rows.map(row => row.model).filter(Boolean))],
    single: summarize(single), chain: summarize(chain),
    disjointChain: summarize(chain.filter(row => !row.overlap)), overlappingChain: summarize(chain.filter(row => row.overlap)),
  };
  writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2));
  if (compare) writeComparisonReview(output, rows);
  else writeGestureReview(output, rows);
  console.log(JSON.stringify(summary));
  for (const worker of workspaces) {
    worker.db?.close();
    const resolved = realpathSync(worker.root);
    if (path.dirname(resolved) === temp && path.basename(resolved).startsWith('steve-gesture-matrix-')) {
      rmSync(resolved, { recursive: true });
    }
  }
}
