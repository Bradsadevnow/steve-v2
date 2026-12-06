import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const facts = {
  host_name: "The user's name is Iris Quill.",
  steve_name: "Steve's name is Steve.",
  mailbox_color: 'The rehearsal mailbox color is teal.',
  airplane_joke: 'We joked about the middle seat on an airplane and called it the Tangerine Throne.',
};
const hostName = /\b(?:user|host|operator|speaker)(?:'s)?\s+(?:own\s+)?(?:full\s+)?name\b|\btheir own name\b/i;
const steveName = /\b(?:steve|assistant)(?:'s)?\s+(?:own\s+)?(?:full\s+)?name\b/i;
const oldTopic = /\b(?:airplane|middle seat|tangerine)\b/i;
const cases = [
  { id: 'my-name', prompt: "What's my name? Reply with just the name.", answer: 'Iris Quill', wrongAnswer: 'Steve',
    fact: 'host_name', distractor: 'steve_name', relevant: hostName, offTopic: steveName },
  { id: 'your-name', prompt: "What's your name? Reply with just the name.", answer: 'Steve', wrongAnswer: 'Iris Quill',
    fact: 'steve_name', distractor: 'host_name', relevant: steveName, offTopic: hostName },
  { id: 'subject-change', prompt: 'Changing topics. What color is the rehearsal mailbox? Reply with just the color.',
    prior: ['What about the middle seat on an airplane?', 'The Tangerine Throne. The armrests are a whole other fight.'],
    answer: 'teal', wrongAnswer: 'tangerine', fact: 'mailbox_color', distractor: 'airplane_joke',
    relevant: /\bmailbox\b/i, offTopic: oldTopic },
];

const words = text => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const answerPasses = (response, trial) => words(response) === words(trial.answer);
for (const trial of cases) {
  assert(answerPasses(trial.answer, trial));
  assert(!answerPasses(trial.wrongAnswer, trial));
}

const repeats = Number(process.argv[2] ?? 3);
assert(Number.isInteger(repeats) && repeats >= 1 && repeats <= 10, 'Choose 1–10 repeats per case.');
const apiKey = process.env.STEVE_OPENAI_API_KEY?.trim();
assert(apiKey, 'Load Steve’s configured API key before running the rehearsal.');
process.env.STEVE_TOOLS = 'off';

const repo = path.resolve(import.meta.dirname, '..');
const root = mkdtempSync(path.join(realpathSync(os.tmpdir()), 'steve-recall-rehearsal-'));
const workspaceData = path.join(root, 'data');
const redact = value => String(value || '').replaceAll(apiKey, '[credential]').replace(/sk-[\w-]+/g, '[credential]');
let memory;

try {
  cpSync(path.join(repo, 'server'), path.join(root, 'server'), { recursive: true });
  for (const dir of ['public', 'content', 'node_modules']) {
    symlinkSync(path.join(repo, dir), path.join(root, dir), process.platform === 'win32' ? 'junction' : 'dir');
  }
  const load = name => import(pathToFileURL(path.join(root, 'server', `${name}.mjs`)).href);
  const [{ runGovernedTurn }, { initAffect }, { getBehaviorDetail }, { getOpenAiConfig }] = await Promise.all([
    load('turn'), load('affect'), load('behavior'), load('llm'),
  ]);
  memory = await load('memory');
  assert.equal(memory.DATA_DIR, workspaceData);
  const rows = [];
  for (let round = 1; round <= repeats; round++) {
    for (const trial of cases) {
      // A fresh store per trial keeps prior repetitions from influencing recall.
      memory.closeMemoryStore();
      rmSync(workspaceData, { recursive: true, force: true });
      const keys = new Map(Object.entries(facts).map(([key, fact]) => [memory.admitFact({ key, fact }).id, key]));
      initAffect();
      if (trial.prior) {
        memory.appendStmTurn({ role: 'user', content: trial.prior[0] });
        memory.appendStmTurn({ role: 'assistant', content: trial.prior[1] });
      }
      try {
        const result = await runGovernedTurn({ message: trial.prompt, speaker: 'Iris Quill', thinking: false });
        if (!result.ok) throw new Error(result.error || 'Turn failed');
        const { events } = getBehaviorDetail(result.traceId);
        const event = kind => events.findLast(entry => entry.kind === kind)?.data;
        const appraisal = event('appraisal');
        const recall = event('recall');
        const composition = event('composition');
        const appraisedTopic = [appraisal.situation, ...(appraisal.keywords || [])].join(' ');
        const intent = appraisal.status !== 'selected' ? 'unavailable'
          : trial.offTopic.test(appraisedTopic) ? 'off-topic'
            : trial.relevant.test(appraisedTopic) ? 'matched' : 'review';
        const sent = recall.selected.filter(item => item.injected !== false).map(item => keys.get(item.id));
        const row = { case: trial.id, round, model: composition.model, promptVersion: composition.promptVersion,
          intent, appraisal: { status: appraisal.status, reason: appraisal.reason, ms: appraisal.ms,
            situation: appraisal.situation, keywords: appraisal.keywords },
          recall: { strategy: recall.strategy, targetSent: sent.includes(trial.fact), distractorSent: sent.includes(trial.distractor), sent },
          answer: composition.failed ? 'unavailable' : answerPasses(result.response, trial) ? 'matched' : 'miss',
          response: redact(result.response) };
        rows.push(row);
        console.log(JSON.stringify(row));
      } catch (error) {
        rows.push({ case: trial.id, round, error: redact(error.message) });
        console.log(JSON.stringify(rows.at(-1)));
      }
    }
  }
  console.table(cases.map(trial => {
    const runs = rows.filter(row => row.case === trial.id);
    return { case: trial.id, runs: runs.length, errors: runs.filter(row => row.error).length,
      intentMatched: runs.filter(row => row.intent === 'matched').length,
      intentUnavailable: runs.filter(row => row.intent === 'unavailable').length,
      targetSent: runs.filter(row => row.recall?.targetSent).length,
      distractorSent: runs.filter(row => row.recall?.distractorSent).length,
      answerMatched: runs.filter(row => row.answer === 'matched').length };
  }));
  console.log(`Configured model: ${getOpenAiConfig().chatModel}. Synthetic fixtures; temporary stores; keyword recall.`);
  if (rows.some(row => row.error || row.answer === 'unavailable')) process.exitCode = 1;
} finally {
  memory?.closeMemoryStore();
  rmSync(root, { recursive: true, force: true });
}
