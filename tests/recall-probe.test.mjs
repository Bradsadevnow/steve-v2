import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, summarize } from '../tools/recall-probe.mjs';

test('recall probes grade recall, reply and links, and summarize rounds', () => {
  const probe = { id: 'direct', test: 'Direct recall', recall: ['calzaghe'], reply: ['Calzaghe'], linked: true };
  const hit = { recalled: [{ id: 1, text: 'Joe Calzaghe was his favorite boxer.', bucket: 'topic' }, { id: 2, text: 'Boxing rhythm.', bucket: 'linked' }], reply: 'Calzaghe, obviously.' };
  assert.equal(grade(probe, hit).pass, true);
  const miss = grade(probe, { recalled: [{ id: 3, text: 'Something else.', bucket: 'topic' }], reply: 'No idea.' });
  assert.deepEqual(miss.checks.map(check => check.ok), [false, false, false]);
  assert.equal(grade({ id: 'quiet', quiet: true }, { recalled: [], reply: 'ok' }).checks.length, 0, 'a negative control is logged, not graded');
  const [summary] = summarize([probe], [[{ id: 'direct', ...hit, grade: grade(probe, hit) }], [{ id: 'direct', error: 'down' }]]);
  assert.deepEqual([summary.runs, summary.errors, summary.passed, summary.recalledAvg, summary.top[0].n], [2, 1, 1, 2, 1]);
});

test('filler words never count as a topic match in recall', async () => {
  const { terms } = await import('../server/memory-recall.mjs');
  assert.deepEqual([...terms('Can you help me write an email about the leaky faucet, lol? Big vibe.')], ['write', 'email', 'leaky', 'faucet']);
  assert.deepEqual([...terms('Who was my favorite boxer again?')], ['boxer']);
  assert.deepEqual([...terms('the fighter who never lost and kept getting back up after getting dropped')], ['fighter', 'lost', 'dropped']);
});

test('conversation probes grade continuity on every turn and measure repetition and the modifiers', () => {
  const probe = { id: 'talk', test: 'Sustained', messages: ['a', 'b', 'c'], everyTurn: ['box'] };
  const memory = (id, text, extra = {}) => ({ id, text, bucket: 'topic', ...extra });
  const turns = [
    { recalled: [memory(1, 'boxing'), memory(2, 'gym')], displaced: [] },
    { recalled: [memory(1, 'boxing'), memory(3, 'boxer'), memory(4, 'ring')], displaced: [] },
    { recalled: [memory(5, 'box set', { rawRank: 4, rank: 1 }), memory(6, 'cards', { rawRank: 1, rank: 2 })],
      displaced: [{ id: 7, reason: 'repetition' }, { id: 8, reason: 'feelings' }] },
  ];
  const last = turns.at(-1);
  const result = { id: 'talk', ...last, turns, grade: grade(probe, { recalled: last.recalled, reply: '', turns }) };
  assert.equal(result.grade.pass, true, 'every turn recalled something about boxing');
  const broken = grade(probe, { recalled: last.recalled, reply: '', turns: [{ recalled: [memory(9, 'weather')] }, ...turns.slice(1)] });
  assert.equal(broken.pass, false);
  const [summary] = summarize([probe], [[result]]);
  assert.equal(summary.repeatShare, Number(((1 / 3 + 0) / 2).toFixed(2)), 'a third of turn 2 repeated turn 1; turn 3 repeated nothing');
  assert.equal(summary.displacedAvg, 2);
  assert.deepEqual(summary.displacedReasons, { repetition: 1, feelings: 1 });
  assert.equal(summary.liftAvg, 3, 'the memory at #4 on relevance was lifted to #1');
});
