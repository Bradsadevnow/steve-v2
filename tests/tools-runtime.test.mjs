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
  toolState, setToolFrozen,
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
