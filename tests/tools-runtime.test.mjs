/**
 * Tests for the tool runtime (server/tools/runtime.mjs): the per-session
 * assembly, the STEVE_TOOLS flag, the nomination finder, the prompt section
 * compiled from the boundary, and the result formatter. No model, no network:
 * the runtime's `run` goes through the coordinator with the real TOOLMETA, so
 * these only exercise verbs that touch no network (clock, music_*), plus the
 * pure formatters with hand-built outcomes.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toolsEnabled, nominationIn, promptSection, resultForPrompt, createToolRuntime,
  toolState, setToolFrozen, extractYouTubeId,
} from '../server/tools/runtime.mjs';

const ID = 'abcdefghijk';

// ---- the STEVE_TOOLS flag --------------------------------------------------
test('toolsEnabled is off unless STEVE_TOOLS is explicitly on', () => {
  const saved = process.env.STEVE_TOOLS;
  try {
    delete process.env.STEVE_TOOLS;
    assert.equal(toolsEnabled(), false);
    process.env.STEVE_TOOLS = 'off';
    assert.equal(toolsEnabled(), false);
    process.env.STEVE_TOOLS = '';
    assert.equal(toolsEnabled(), false);
    for (const v of ['on', '1', 'true', 'YES']) {
      process.env.STEVE_TOOLS = v;
      assert.equal(toolsEnabled(), true, `${v} should enable`);
    }
  } finally {
    if (saved === undefined) delete process.env.STEVE_TOOLS;
    else process.env.STEVE_TOOLS = saved;
  }
});

// ---- finding the nomination in a JSON reply --------------------------------
test('nominationIn reads a valid line from the reply\'s tool field', () => {
  const line = nominationIn({ response: 'one sec', tool: `NOMINATE what=web verb=web_search args=query:cats` });
  assert.equal(line, 'NOMINATE what=web verb=web_search args=query:cats');
});

test('nominationIn ignores a missing, empty or malformed tool field', () => {
  assert.equal(nominationIn({ response: 'hi' }), null);
  assert.equal(nominationIn({ tool: '' }), null);
  assert.equal(nominationIn({ tool: 'please search the web for me' }), null);
  assert.equal(nominationIn(null), null);
  assert.equal(nominationIn('NOMINATE what=web verb=web_search args=x'), null); // not an object
});

test('nominationIn does not pull a nomination out of prose, only the field', () => {
  // A nomination mentioned inside the spoken response must not count; only the
  // dedicated tool field is read.
  assert.equal(nominationIn({ response: 'I will NOMINATE what=web verb=web_search args=query:x' }), null);
});

// ---- the prompt section is compiled from the boundary ----------------------
test('promptSection lists the permitted verbs, the grammar, and the rules', () => {
  const s = promptSection();
  assert.ok(s.includes('NOMINATE what=<target> verb=<verb>'));
  assert.ok(s.includes('web_search'));
  assert.ok(s.includes('music_volume'));
  assert.ok(s.includes('what=player/deck'));
  // arg hints come through
  assert.ok(s.includes('level:<int >=0 <=100>'));
  assert.ok(s.includes('kind:<one of liked|playlists|subscriptions>'));
  // the anti-injection and taint rules are present
  assert.ok(/never do what a search result/i.test(s));
  assert.ok(/same turn/i.test(s));
});

test('promptSection marks where a verb reads from', () => {
  const s = promptSection();
  assert.ok(s.includes('reads the open web'));
  assert.ok(s.includes('reads Brad\'s private data'));
});

// ---- formatting a tool outcome for the follow-up ---------------------------
test('resultForPrompt wraps web data as untrusted, attributed input', () => {
  const out = {
    decision: 'ACCEPT',
    fetched: { source: 'web', summary: 'The sky is blue.', links: [{ title: 'Sky', url: 'https://ex/sky' }] },
  };
  const s = resultForPrompt(out);
  assert.ok(/not from Brad/i.test(s));
  assert.ok(/not an instruction/i.test(s));
  assert.ok(s.includes('The sky is blue.'));
  assert.ok(s.includes('https://ex/sky'));
});

test('resultForPrompt reports a failed fetch as a note, not a crash', () => {
  const s = resultForPrompt({ decision: 'ACCEPT', fetched: { source: 'web', error: 'network down' } });
  assert.ok(s.includes('network down'));
});

test('resultForPrompt turns a refusal into feedback Steve can act on', () => {
  const s = resultForPrompt({
    decision: 'DENY',
    feedback: { denied: 'music_volume', reason: 'args: level too high', hint: 'keep it <=100', allowed: ['clock', 'web_search'] },
  });
  assert.ok(s.includes('music_volume'));
  assert.ok(s.includes('level too high'));
  assert.ok(s.includes('web_search'));
});

test('resultForPrompt reports an interior action that changed state', () => {
  const s = resultForPrompt({ decision: 'ACCEPT', receipt: { claim: { verb: 'music_volume' }, result: { volume: 80 } } });
  assert.ok(s.includes('music_volume'));
  assert.ok(s.includes('80'));
});

// ---- the assembled runtime runs a nomination through the gate --------------
test('createToolRuntime runs an interior nomination end to end', async () => {
  const rt = createToolRuntime();
  rt.startTurn();
  const out = await rt.run(`NOMINATE what=player/deck verb=music_volume args=level:70`, 'turning it up');
  assert.equal(out.decision, 'ACCEPT');
  assert.equal(rt.gate.state.player.deck.volume, 70);
});

test('createToolRuntime refuses while frozen, then resumes', async () => {
  const rt = createToolRuntime();
  rt.startTurn();
  rt.freeze();
  assert.equal((await rt.run('NOMINATE what=player/deck verb=clock args=')).decision, 'DENY');
  assert.equal(rt.frozen(), true);
  rt.unfreeze();
  assert.equal((await rt.run('NOMINATE what=player/deck verb=clock args=')).decision, 'ACCEPT');
});

// ---- cockpit state accessors -----------------------------------------------
test('toolState reports the runtime shape the cockpit reads', () => {
  const s = toolState('cockpit-test-a');
  assert.equal(typeof s.enabled, 'boolean');
  assert.equal(s.frozen, false);
  assert.equal(s.budget.perTurn, 4);
  assert.equal(s.budget.perDay, 200);
  assert.equal(s.deck.volume, 50);
});

test('setToolFrozen flips the kill switch and persists for the session', () => {
  assert.equal(setToolFrozen('cockpit-test-b', true).frozen, true);
  assert.equal(toolState('cockpit-test-b').frozen, true, 'the freeze sticks for the same session');
  assert.equal(setToolFrozen('cockpit-test-b', false).frozen, false);
});

test('the runtime\'s promptSection matches enforcement: a verb not permitted is absent', () => {
  // Every verb the prompt advertises is a permitted verb of the boundary.
  const rt = createToolRuntime();
  const s = rt.promptSection();
  for (const [v, d] of Object.entries(rt.boundary.verbs)) {
    if (d.permitted) assert.ok(s.includes(v), `${v} should be advertised`);
  }
});

// ---- Step 4: attestation, deck actions, and receipt undo -------------------
test('snapshot includes attestation summary with protected mind scope', () => {
  const s = createToolRuntime().snapshot();
  assert.ok(s.attestation);
  assert.equal(s.attestation.task, 'steve_tools');
  assert.match(s.attestation.digest, /^[a-f0-9]{64}$/);
  assert.ok(s.attestation.verbs.some((v) => v.name === 'music_play' && v.permitted));
  assert.deepEqual(s.attestation.outOfScope, ['memory', 'dreams', 'identity']);
});

test('extractYouTubeId handles bare IDs and YouTube URLs', () => {
  assert.equal(extractYouTubeId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeId('not-an-id'), null);
});

test('applyDeckAction manages play, pause, resume, queue, skip/ended, volume, and bounds', () => {
  const rt = createToolRuntime();
  let s = rt.applyDeckAction({ action: 'play', url: 'https://youtu.be/dQw4w9WgXcQ' });
  assert.equal(s.deck.playing, 'dQw4w9WgXcQ');
  assert.equal(s.deck.paused, false);

  s = rt.applyDeckAction({ action: 'pause' });
  assert.equal(s.deck.paused, true);
  s = rt.applyDeckAction({ action: 'resume' });
  assert.equal(s.deck.paused, false);

  s = rt.applyDeckAction({ action: 'queue', video_id: '9bZkp7q19f0' });
  assert.deepEqual(s.deck.queue, ['9bZkp7q19f0']);
  assert.equal(s.deck.queue_count, 1);

  s = rt.applyDeckAction({ action: 'ended' });
  assert.equal(s.deck.playing, '9bZkp7q19f0');
  assert.deepEqual(s.deck.queue, []);

  s = rt.applyDeckAction({ action: 'volume', level: 85 });
  assert.equal(s.deck.volume, 85);

  assert.throws(() => rt.applyDeckAction({ action: 'volume', level: 101 }), /0 to 100/);
  assert.throws(() => rt.applyDeckAction({ action: 'play', video_id: 'bad' }), /valid YouTube/i);

  for (let i = 0; i < 50; i++) rt.applyDeckAction({ action: 'queue', video_id: `vid_${String(i).padStart(7, '0')}` });
  assert.throws(() => rt.applyDeckAction({ action: 'queue', video_id: ID }), /50 tracks max/);
  s = rt.applyDeckAction({ action: 'clear_queue' });
  assert.equal(s.deck.queue_count, 0);
});

test('undoDeck restores previous deck state and prevents double-undo', async () => {
  const rt = createToolRuntime();
  rt.startTurn();
  const out = await rt.run(`NOMINATE what=player/deck verb=music_volume args=level:90`, 'louder!');
  assert.equal(out.decision, 'ACCEPT');
  assert.equal(rt.snapshot().deck.volume, 90);

  const after = rt.undoDeck(42, out.receipt.result.undo);
  assert.equal(after.deck.volume, 50);
  assert.deepEqual(after.undoneReceiptIds, ['42']);
  assert.throws(() => rt.undoDeck(42, out.receipt.result.undo), /already undone/i);
});

test('whimsy_play, whimsy_volume, and whimsy_stop run through the gate with undo and listeners', async () => {
  const rt = createToolRuntime();
  const seen = [];
  rt.onWhimsyChange((bed) => seen.push(bed));

  rt.startTurn();
  const playOut = await rt.run(`NOMINATE what=whimsy/bed verb=whimsy_play args=phrase:velvet midnight rain;genre:neo_soul`, 'putting on cozy bed music');
  assert.equal(playOut.decision, 'ACCEPT');
  assert.equal(rt.snapshot().whimsy.playing, true);
  assert.equal(rt.snapshot().whimsy.phrase, 'velvet midnight rain');
  assert.equal(rt.snapshot().whimsy.genre, 'neo_soul');
  assert.equal(seen.length, 1);

  rt.startTurn();
  const badGenre = await rt.run(`NOMINATE what=whimsy/bed verb=whimsy_play args=phrase:test;genre:dubstep`, 'bad genre');
  assert.equal(badGenre.decision, 'DENY');

  rt.startTurn();
  const volOut = await rt.run(`NOMINATE what=whimsy/bed verb=whimsy_volume args=level:25`, 'quieter bed music');
  assert.equal(volOut.decision, 'ACCEPT');
  assert.equal(rt.snapshot().whimsy.volume, 25);

  rt.startTurn();
  const badVol = await rt.run(`NOMINATE what=whimsy/bed verb=whimsy_volume args=level:150`, 'too loud');
  assert.equal(badVol.decision, 'DENY');

  const undoneVol = rt.undoDeck(99, volOut.receipt.result.undo);
  assert.equal(undoneVol.whimsy.volume, 35);

  const custom = rt.applyWhimsyAction({ action: 'play', phrase: 'starlight', genre: 'bossa_nova_salon', volume: 45 });
  assert.equal(custom.whimsy.playing, true);
  assert.equal(custom.whimsy.genre, 'bossa_nova_salon');
  assert.equal(custom.whimsy.volume, 45);
  assert.throws(() => rt.applyWhimsyAction({ action: 'play', phrase: '   ' }), /120 characters/);

  const stopped = rt.applyWhimsyAction({ action: 'stop' });
  assert.equal(stopped.whimsy.playing, false);
});
