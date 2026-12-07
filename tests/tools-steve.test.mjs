/**
 * Tests for Steve's boundary instance: the boundary + verbs (steve-boundary.mjs),
 * the destructive guard (destructive-guard.mjs), and the per-turn coordinator
 * (coordinator.mjs). Gate-level checks use the gate directly; taint, freeze and
 * budget are coordinator-level. No model, no network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Boundary, Gate, ACCEPT, DENY } from '../server/tools/gate.mjs';
import { SPEC, TOOLMETA, VERBS, seed } from '../server/tools/steve-boundary.mjs';
import { screen, screenCommand } from '../server/tools/destructive-guard.mjs';
import { Coordinator } from '../server/tools/coordinator.mjs';

const ID = 'abcdefghijk'; // a valid 11-char YouTube id

// Steve himself may only search and rickroll. These tests drive the gate's
// machinery (invariants, caps, taint, undo) through the other declared verbs,
// so they use a copy of his boundary with every verb switched on.
const EVERY_VERB = structuredClone(SPEC);
for (const def of Object.values(EVERY_VERB.verbs)) def.permitted = true;
EVERY_VERB.policy = [{ id: 'test-every-verb', effect: 'allow', to: ['group:crew'], verbs: Object.keys(EVERY_VERB.verbs) }];

const NOM = (what, verb, args) => `let me do this\nNOMINATE what=${what} verb=${verb} args=${args}`;

function newGate(tools = VERBS) {
  return new Gate(new Boundary(EVERY_VERB), seed(), tools, { principal: 'steve' });
}
function newCoord(opts = {}) {
  return new Coordinator(newGate(), TOOLMETA, opts);
}

// ---- boundary compiles -----------------------------------------------------
test('Steve\'s boundary compiles and attests its verbs and scope', () => {
  const b = new Boundary(SPEC);
  const att = b.attestation();
  assert.equal(att.task, 'steve_tools');
  assert.ok('music_volume' in att.verbs);
  assert.ok(att.scope.some((s) => s.includes('player')));
  assert.ok(att.invariants.includes('queue_capped'));
});

test('memory/dreams/identity are out of scope: no verb can name them', () => {
  const b = new Boundary(SPEC);
  assert.equal(b.inScope('memory/42'), false);
  assert.equal(b.inScope('dreams/7'), false);
  assert.equal(b.inScope('player/deck'), true);
});

// ---- interior verbs --------------------------------------------------------
test('clock reads without touching state', () => {
  const g = newGate();
  const before = JSON.stringify(g.state);
  const r = g.adjudicate(NOM('player/deck', 'clock', ''));
  assert.equal(r.decision, ACCEPT);
  assert.ok(r.result.now);
  assert.equal(JSON.stringify(g.state), before);
});

test('music_volume lands within range', () => {
  const g = newGate();
  const r = g.adjudicate(NOM('player/deck', 'music_volume', 'level:80'));
  assert.equal(r.decision, ACCEPT);
  assert.equal(g.state.player.deck.volume, 80);
});

test('a volume past the arg ceiling is denied at args', () => {
  const g = newGate();
  const r = g.adjudicate(NOM('player/deck', 'music_volume', 'level:150'));
  assert.equal(r.decision, DENY);
  assert.equal(r.decision_basis.at(-1)[0], 'args');
});

test('a buggy effect that sets volume out of range is caught by the invariant', () => {
  const tools = { ...VERBS, music_volume: (s) => { s.player.deck.volume = 200; return {}; } };
  const g = newGate(tools);
  const r = g.adjudicate(NOM('player/deck', 'music_volume', 'level:50'));
  assert.equal(r.decision, DENY);
  assert.ok(r.decision_basis.some((c) => c[0] === 'invariant' && c[2].includes('volume_ceiling')));
  assert.equal(g.state.player.deck.volume, 50); // rolled back to seed
});

test('music_play then skip walks the queue', () => {
  const g = newGate();
  g.adjudicate(NOM('player/deck', 'music_queue', `video_id:${ID}`));
  g.adjudicate(NOM('player/deck', 'music_play', `video_id:${ID}`));
  const r = g.adjudicate(NOM('player/deck', 'music_skip', ''));
  assert.equal(r.decision, ACCEPT);
  assert.equal(g.state.player.deck.queue_count, 0);
});

test('the queue cap holds against composition', () => {
  const g = newGate();
  for (let i = 0; i < 50; i++) {
    const r = g.adjudicate(NOM('player/deck', 'music_queue', `video_id:${ID}`));
    assert.equal(r.decision, ACCEPT);
  }
  const r = g.adjudicate(NOM('player/deck', 'music_queue', `video_id:${ID}`));
  assert.equal(r.decision, DENY);
  assert.ok(r.decision_basis.some((c) => c[0] === 'invariant' && c[2].includes('queue_capped')));
  assert.equal(g.state.player.deck.queue_count, 50);
});

// ---- edge explorers read, write nothing ------------------------------------
test('web_search is accepted, returns attributed data, and changes no state', () => {
  const g = newGate();
  const before = JSON.stringify(g.state);
  const r = g.adjudicate(NOM('web', 'web_search', 'query:who won'));
  assert.equal(r.decision, ACCEPT);
  assert.equal(r.result.source, 'web');
  assert.equal(JSON.stringify(g.state), before);
});

// ---- the destructive guard -------------------------------------------------
test('the destructive guard matches unambiguous destruction', () => {
  assert.ok(screenCommand('rm -rf /'));
  assert.ok(screenCommand('DROP TABLE orders'));
  assert.ok(screenCommand('sudo shutdown now'));
  assert.ok(screen('x', { command: 'mkfs.ext4 /dev/sda' }));
  assert.ok(screen('x', { script: 'rm -rf data/dreams' }));
});

test('the destructive guard does not trip on normal music or search args', () => {
  assert.equal(screen('music_play', { video_id: ID }), null);
  assert.equal(screen('music_volume', { level: 80 }), null);
  assert.equal(screen('web_search', { query: 'best lofi beats to study to' }), null);
  assert.equal(screen('web_search', { query: 'history of the format command' }), null);
});

// ---- coordinator: taint (run is async; it fulfills authorized reads) -------
// A fake fulfill keeps these off the network; the real one is tested separately.
const fakeMeta = { ...TOOLMETA, web_search: { ...TOOLMETA.web_search, fulfill: async (a) => ({ source: 'web', query: a.query, summary: 'faked', links: [] }) } };
const fakeCoord = (opts = {}) => new Coordinator(newGate(), fakeMeta, opts);

test('public then private in one turn is refused by taint', async () => {
  const c = fakeCoord();
  const a = await c.run(NOM('web', 'web_search', 'query:cats'));
  assert.equal(a.decision, ACCEPT);
  const b = await c.run(NOM('youtube', 'youtube_lookup', 'kind:liked'));
  assert.equal(b.decision, DENY);
  assert.equal(b.stage, 'taint');
  assert.ok(b.feedback.hint.includes('open web'));
});

test('private then public in one turn is refused by taint', async () => {
  const c = fakeCoord();
  assert.equal((await c.run(NOM('youtube', 'youtube_lookup', 'kind:liked'))).decision, ACCEPT);
  const b = await c.run(NOM('web', 'web_search', 'query:cats'));
  assert.equal(b.decision, DENY);
  assert.equal(b.stage, 'taint');
});

test('a fresh turn clears taint', async () => {
  const c = fakeCoord();
  await c.run(NOM('web', 'web_search', 'query:cats'));
  c.startTurn();
  assert.equal((await c.run(NOM('youtube', 'youtube_lookup', 'kind:liked'))).decision, ACCEPT);
});

test('interior verbs do not taint the turn', async () => {
  const c = fakeCoord();
  await c.run(NOM('player/deck', 'music_volume', 'level:60'));
  // still free to read either side afterwards
  assert.equal((await c.run(NOM('web', 'web_search', 'query:cats'))).decision, ACCEPT);
});

// ---- coordinator: fulfilling an authorized read ----------------------------
test('an authorized web_search is fulfilled and its data returned for the follow-up', async () => {
  const c = fakeCoord();
  const r = await c.run(NOM('web', 'web_search', 'query:who won the game'));
  assert.equal(r.decision, ACCEPT);
  assert.equal(r.fetched.source, 'web');
  assert.equal(r.fetched.summary, 'faked');
});

test('a fulfill that throws becomes a soft error, not a crash, and still taints', async () => {
  const meta = { ...TOOLMETA, web_search: { ...TOOLMETA.web_search, fulfill: async () => { throw new Error('network down'); } } };
  const c = new Coordinator(newGate(), meta);
  const r = await c.run(NOM('web', 'web_search', 'query:cats'));
  assert.equal(r.decision, ACCEPT);
  assert.ok(r.fetched.error.includes('network down'));
  // the turn is tainted even though the fetch failed: it reached for the edge
  assert.equal((await c.run(NOM('youtube', 'youtube_lookup', 'kind:liked'))).decision, DENY);
});

// ---- coordinator: freeze and budget ---------------------------------------
test('freeze stops the next action within the turn', async () => {
  const c = fakeCoord();
  c.freeze();
  const r = await c.run(NOM('player/deck', 'clock', ''));
  assert.equal(r.decision, DENY);
  assert.equal(r.stage, 'freeze');
});

test('the per-turn budget refuses past its limit', async () => {
  const c = fakeCoord({ budgetPerTurn: 2 });
  assert.equal((await c.run(NOM('player/deck', 'clock', ''))).decision, ACCEPT);
  assert.equal((await c.run(NOM('player/deck', 'clock', ''))).decision, ACCEPT);
  const r = await c.run(NOM('player/deck', 'clock', ''));
  assert.equal(r.decision, DENY);
  assert.equal(r.stage, 'budget');
});

// ---- coordinator: destructive guard wiring ---------------------------------
test('the coordinator blocks a screenable verb carrying a destructive arg', async () => {
  // web_search args are free text; it is NOT screened in real TOOLMETA (that
  // would false-positive on legit queries). Marking it screenable here proves
  // the coordinator runs the guard before the gate.
  const meta = { ...TOOLMETA, web_search: { kind: 'read_public', source: 'public', screen: true } };
  const c = new Coordinator(newGate(), meta);
  const r = await c.run(NOM('web', 'web_search', 'query:rm -rf /'));
  assert.equal(r.decision, DENY);
  assert.equal(r.stage, 'destructive');
});

// ---- coordinator: denial feedback shape ------------------------------------
test('a gate refusal comes back as denial feedback Steve can use', async () => {
  const c = fakeCoord();
  const r = await c.run(NOM('player/deck', 'music_volume', 'level:150'));
  assert.equal(r.decision, DENY);
  assert.equal(r.stage, 'gate');
  assert.equal(r.feedback.denied, 'music_volume');
  assert.ok(Array.isArray(r.feedback.allowed));
  assert.ok(r.feedback.allowed.includes('web_search'));
});
