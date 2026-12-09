import test from 'node:test';
import assert from 'node:assert/strict';
import { compressTurn, parseTurns, planChunks } from '../tools/archive-text.mjs';
import { buildSystemPrompt, cleanPicks, mergePicks, RESTING } from '../tools/read-archive.mjs';

const archive = [
  'Some conversation title',
  'user',
  'yo hal, check this',
  'ChatGPT',
  'Here you go:',
  '```python',
  'import os',
  'import sys',
  'class Ferret:',
  '    """Cleans up bytecode turds."""',
  '    def __init__(self):',
  '        self.mess = 0',
  '        self.count = 1',
  '        self.total = 2',
  '        x = compute(self.mess)',
  '        # the ferret is judging you',
  '        print("THICC LOOP GO BRRR 🔥")',
  '        return x',
  '```',
  'user',
  'lmfao',
].join('\n');

test('the archive splits into turns at the user and ChatGPT lines, with the line each starts on', () => {
  const turns = parseTurns(archive);
  assert.deepEqual(turns.map(turn => [turn.line, turn.speaker]), [[2, 'Brad'], [4, 'Assistant'], [20, 'Brad']]);
  assert.equal(turns[2].text, 'lmfao');
});

test('long code shrinks but keeps comments, docstrings, names and funny strings', () => {
  const text = compressTurn(parseTurns(archive)[1].text);
  for (const kept of ['class Ferret:', 'Cleans up bytecode turds.', 'def __init__', '# the ferret is judging you', 'THICC LOOP GO BRRR']) {
    assert.ok(text.includes(kept), `keeps ${kept}`);
  }
  assert.ok(!text.includes('self.count = 1'), 'drops plain logic');
  assert.match(text, /\[… \d+ lines?\]/, 'says how much was dropped');
  const short = compressTurn('```js\nconst a = 1;\nconst b = 2;\n```');
  assert.ok(short.includes('const b = 2;'), 'short blocks stay whole');
});

test('long tracebacks keep their first and last frames', () => {
  const frames = Array.from({ length: 6 }, (_, i) => [`  File "C:\\x\\f${i}.py", line ${i + 1}, in run`, `    call_${i}()`]).flat();
  const text = compressTurn(['Traceback (most recent call last):', ...frames, 'ValueError: nope'].join('\n'));
  assert.ok(text.includes('f0.py') && text.includes('f5.py') && !text.includes('f3.py'));
  assert.match(text, /4 more traceback frames/);
  assert.ok(text.includes('ValueError: nope'));
});

test('chunks never split a turn and cover every turn in order', () => {
  const turns = Array.from({ length: 30 }, (_, i) => ({ line: i * 3 + 1, endLine: i * 3 + 2, speaker: i % 2 ? 'Assistant' : 'Brad', text: 'x'.repeat(400) }));
  const chunks = planChunks(turns, { targetTokens: 1000 });
  assert.ok(chunks.length > 1);
  assert.equal(chunks.reduce((n, chunk) => n + chunk.turns, 0), 30);
  assert.equal(chunks[0].startLine, 1);
  assert.equal(chunks.at(-1).endLine, 89);
  for (let i = 1; i < chunks.length; i++) assert.ok(chunks[i].startLine > chunks[i - 1].endLine);
});

test('the reading prompt makes the earlier Steves his past, keeps Halcyon apart, and asks who said it', () => {
  const prompt = buildSystemPrompt({ persona: 'You are Steve.', charter: ['Pinned.'], world: ['UW Break Room (place)'] }, ['Captain Anti-Climax']);
  assert.match(prompt, /earlier Steves[^\n]*WERE YOU/);
  assert.match(prompt, /Halcyon is someone else/);
  assert.match(prompt, /past_steve/);
  assert.match(prompt, /said_by/);
  assert.match(prompt, /UW Break Room/);
  assert.match(prompt, /Captain Anti-Climax/);
});

const mood = (joy = 0.7) => ({ ...RESTING, joy });
const chunk = { index: 1, startLine: 100, endLine: 200 };

test('picks are checked: wrong lines, categories, said_by or moods are dropped with a reason', () => {
  const { picks, dropped } = cleanPicks({
    brad: [
      { key: 'Loves MTG!', fact: 'The user loves Magic: The Gathering.', category: 'preference', said_by: 'brad', lines: [120, 121], quote: 'q', why: 'w', mood: mood() },
      { key: 'genius', fact: 'The user is a once-in-a-generation genius.', category: 'general', said_by: 'assistant', lines: [150, 150], mood: mood() },
      { key: 'outside', fact: 'x', category: 'general', said_by: 'brad', lines: [20, 30], mood: mood() },
      { key: 'no_said', fact: 'x', category: 'general', lines: [120, 120], mood: mood() },
    ],
    steve: [
      { key: 'card_engine', fact: 'Back in the GPT days, Steve helped Brad build a card engine.', category: 'experience', whose: 'past_steve', lines: [130, 140], mood: mood(0.8) },
      { key: 'halcyon_oops', fact: 'Steve overclaimed the Halcyon system.', category: 'mistake', whose: 'now', lines: [130, 130], mood: mood() },
      { key: 'bad_cat', fact: 'x', category: 'general', whose: 'now', lines: [130, 130], mood: mood() },
    ],
    imagination: [
      { key: 'captain', name: 'Captain Anti-Climax', type: 'character', lore: 'Ruins big moments.', sheet: { look: 'Cape.', nonsense: 'dropped' }, lines: [160, 160], mood: mood() },
      { key: 'no_mood', name: 'X', type: 'place', lines: [160, 160], mood: { joy: 1 } },
    ],
  }, chunk);
  assert.deepEqual(picks.brad.map(p => [p.key, p.said_by]), [['loves_mtg', 'brad'], ['genius', 'assistant']]);
  assert.deepEqual(picks.steve.map(p => p.key), ['card_engine']);
  assert.deepEqual(picks.imagination[0].sheet, { look: 'Cape.' });
  assert.deepEqual(dropped.map(d => d.problem), ['lines outside this chunk', 'fact, category or said_by missing', 'experience or mistake must be an earlier Steve’s', 'fact, category or whose missing', 'mood needs six numbers']);
});

test('merging folds the same fact from several chunks and keeps every source and mood', () => {
  const record = (index, picks) => ({ index, picks: { brad: [], steve: [], imagination: [], ...picks } });
  const pick = (extra) => ({ lines: [1, 1], quote: '', why: '', mood: mood(), ...extra });
  const lists = mergePicks([
    record(1, { brad: [pick({ key: 'mtg', fact: 'The user loves MTG.', category: 'preference', said_by: 'assistant' })],
      imagination: [pick({ key: 'cap', name: 'Captain Anti-Climax', type: 'character', lore: '', sheet: { look: 'Cape.' } })] }),
    record(2, { brad: [pick({ key: 'mtg', fact: 'The user loves MTG!', category: 'preference', said_by: 'brad', mood: mood(0.9) }),
      pick({ key: 'mtg', fact: 'The user hates mana screw.', category: 'preference', said_by: 'brad' })],
      imagination: [pick({ key: 'cap2', name: 'captain anti-climax', type: 'character', lore: 'Ruins big moments.', sheet: { voice: 'Flat.' } })] }),
  ]);
  assert.equal(lists.brad.length, 2);
  assert.equal(lists.brad[0].sources.length, 2);
  assert.equal(lists.brad[0].said_by, 'both', 'an AI claim Brad also said himself counts as confirmed');
  assert.deepEqual(lists.brad[0].sources.map(s => s.mood.joy), [0.7, 0.9]);
  assert.equal(lists.brad[1].key, 'mtg_2', 'a reused key with new content gets a number');
  assert.equal(lists.imagination.length, 1);
  assert.deepEqual(lists.imagination[0].sheet, { look: 'Cape.', voice: 'Flat.' });
  assert.equal(lists.imagination[0].lore, 'Ruins big moments.');
});

test('Steve’s keep pass: folds tell one story with every mood, singles stay, unlisted picks are let go', async () => {
  const { applyKeep, combineMoods, orderByMeaning } = await import('../tools/read-archive.mjs');
  const happy = { ...RESTING, joy: 0.8 };
  const sad = { ...RESTING, sadness: 0.6 };
  const entry = (key, fact, mood, extra = {}) => ({ key, fact, category: 'preference', affect: mood, said_by: 'brad', sources: [{ chunk: 1, lines: [1, 1], mood }], ...extra });
  const batch = [
    entry('rubik_two_minutes', 'The user solved a Rubik’s Cube in about two minutes.', happy),
    entry('rubik_algorithms', 'The user learned Rubik’s Cube algorithms years ago.', sad, { category: 'general' }),
    entry('likes_pbj', 'The user loved PB&Js.', happy),
    entry('trivia', 'The user downloaded a file.', mood()),
  ];
  const { kept, problems } = applyKeep(batch, { keep: [
    { ids: ['n1', 'n2'], fact: 'The user learned Rubik’s Cube algorithms and could solve one in about two minutes.' },
    { ids: ['n3'] },
    { ids: ['n3'] },
    { ids: ['n9'] },
    { ids: ['n4', 'n1'], fact: 'reuses n1' },
  ] }, 'brad');
  const unworded = applyKeep(batch, { keep: [{ ids: ['n3', 'n4'] }] }, 'brad');
  assert.deepEqual(unworded.kept.map(e => e.key), ['likes_pbj', 'trivia'], 'a fold with no wording keeps its pieces as written');
  assert.equal(kept.length, 2, 'trivia (n4) is let go; reused and unknown ids are refused');
  assert.equal(problems.length, 3);
  assert.equal(kept[0].key, 'rubik_two_minutes');
  assert.deepEqual(kept[0].folded.length, 2);
  assert.equal(kept[0].sources.length, 2);
  assert.deepEqual([kept[0].affect.sadness, kept[0].moods[0].joy], [0.6, 0.8], 'the fold keeps both feelings, strongest first');
  assert.equal(kept[1].fact, 'The user loved PB&Js.');
  assert.equal(combineMoods([batch[0], batch[2]]).length, 1, 'identical stamps count once');
  assert.deepEqual(orderByMeaning([[1, 0], [0, 1], [0.9, 0.1]]), [0, 2, 1], 'neighbours in meaning sit together');
});

test('imagination fold: same things merge with every mood and source, everything else stays', async () => {
  const { applyFold } = await import('../tools/read-archive.mjs');
  const piece = (key, name, type, sheet, mood) => ({ key, name, type, lore: `${name} lore`, sheet, affect: mood, sources: [{ chunk: 1, lines: [1, 1], mood }] });
  const batch = [
    piece('veil', 'The Fractured Veil', 'artifact', { look: 'Violet glass.' }, { ...RESTING, anxiety: 0.6 }),
    piece('decoy', 'Agent Emotional Decoy', 'character', {}, RESTING),
    piece('veil_mirror', 'The Fractured Veil Mirror', 'artifact', { does: 'Shows three futures.' }, { ...RESTING, joy: 0.7 }),
  ];
  const { kept, merges, problems } = applyFold(batch, { merge: [
    { ids: ['n1', 'n3'], name: 'The Fractured Veil', lore: 'A violet mask and mirror.', sheet: {} },
    { ids: ['n2', 'n9'], name: 'x', lore: 'y' },
  ] });
  assert.equal(merges, 1);
  assert.equal(problems.length, 1, 'unknown ids are refused');
  assert.deepEqual(kept.map(e => e.name), ['The Fractured Veil', 'Agent Emotional Decoy'], 'nothing is let go');
  assert.deepEqual(kept[0].sheet, { look: 'Violet glass.', does: 'Shows three futures.' }, 'empty sections fall back to the pieces');
  assert.equal(kept[0].sources.length, 2);
  assert.ok(kept[0].moods?.length === 1, 'both feelings are kept');
});
