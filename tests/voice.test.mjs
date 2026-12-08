import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createVoiceStream, spokenWithTags, stripSpeechTags, takePhrases, voiceStyle } from '../server/voice-stream.mjs';
import { createVoiceEngine } from '../server/voice-engine.mjs';
import { StageVoice } from '../public/js/stage-voice.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function settleQueue(session) {
  for (let i = 0; i < 20; i++) { await session.queue; await tick(); }
}

/** A fake engine: each phrase yields two chunks, unless `failOn(text, call)` says to throw. */
function fakeEngine({ failOn = () => false } = {}) {
  const calls = [];
  return {
    state: 'ready', calls,
    async *speak(text, { signal }) {
      calls.push(text);
      if (failOn(text, calls.length)) throw new Error('engine crashed');
      for (let i = 0; i < 2; i++) {
        if (signal?.aborted) throw new Error('aborted');
        await tick();
        yield Buffer.alloc(960);   // 10 ms at 48 kHz
      }
    },
  };
}

function harness(options = {}) {
  const sent = [];
  const records = [];
  const fallbacks = [];
  const engine = fakeEngine(options);
  const stream = createVoiceStream({
    engine, send: message => { sent.push(message); return true; },
    fallback: text => fallbacks.push(text), record: (turn, summary) => records.push({ turn, summary }),
  });
  return { stream, engine, sent, records, fallbacks };
}

test('phrases break at sentences and long clauses, and tags stay with their phrase', () => {
  const text = 'Okay, that is dumb. I love it [laughing] Next one';
  const first = takePhrases(text, 0);
  assert.deepEqual(first.phrases, ['Okay, that is dumb.']);
  const rest = takePhrases(text, first.consumed, { final: true });
  assert.deepEqual(rest.phrases, ['I love it [laughing] Next one']);
  assert.deepEqual(takePhrases('Hi there! [laughing] So', 0).phrases, ['Hi there! [laughing]']);
  assert.deepEqual(takePhrases('Half a sente', 0).phrases, [], 'an unfinished sentence waits for more text');
  const long = `${'word '.repeat(14)}and then, more words follow here`;
  assert.equal(takePhrases(long, 0).phrases.length, 1, 'a long clause breaks at its comma');
});

test('speech tags are kept for the voice and removed from the text', () => {
  assert.equal(stripSpeechTags('[sigh] Fine. I love it [laughing]'), 'Fine. I love it');
  assert.equal(spokenWithTags('[sigh] Fine [laughing] *wink* [dance]'), '[sigh] Fine wink');
  assert.equal(voiceStyle('sadness', 4), '');
  assert.equal(voiceStyle('joy', 1), 'relaxed, a little happy and warm');
  assert.equal(voiceStyle('amused', 3), voiceStyle('joy', 3), 'an old family name gets its emotion\'s delivery');
});

test('a streamed turn tags every chunk with its turn and sequence, and records what was played', async () => {
  const { stream, sent, records } = harness();
  const session = stream.begin({ id: 't1' }, { reaction: 'amused', intensity: 3 });
  session.push('Hello there. How are');
  session.finish('Hello there. How are you?');
  await settleQueue(session);
  const chunks = sent.filter(m => m.type === 'voice_chunk');
  assert.equal(chunks.length, 4);
  assert.ok(chunks.every(m => m.turnId === 't1'));
  assert.deepEqual(chunks.map(m => m.seq), [0, 0, 1, 1]);
  assert.deepEqual(chunks.map(m => m.sentence), [1, 1, 2, 2], 'each chunk names the sentence it belongs to');
  assert.ok(sent.some(m => m.type === 'voice_end' && m.turnId === 't1'));
  stream.played({ turnId: 't1', seq: 0, complete: true });
  stream.played({ turnId: 't1', seq: 1, complete: true });
  assert.equal(records.length, 1);
  const { summary } = records[0];
  assert.equal(summary.outcome, 'complete');
  assert.equal(summary.playedText, 'Hello there. How are you?');
  assert.equal(summary.interrupted, false);
});

test('a phrase cut at a clause stays in its sentence', async () => {
  const { stream, sent } = harness();
  const session = stream.begin({ id: 't9' });
  session.finish('Okay so here is the thing about that whole situation last week, it was wild. [laughing] Right?');
  await settleQueue(session);
  const sentences = new Map(sent.filter(m => m.type === 'voice_chunk').map(m => [m.seq, m.sentence]));
  assert.deepEqual([...sentences.values()], [1, 1, 2]);
});

test('cancelling stops generation and playback, and keeps generated apart from played', async () => {
  const { stream, sent, records, engine } = harness();
  const session = stream.begin({ id: 't2' });
  session.push('One. Two. Three. Four.');
  await tick(); await tick(); await tick();
  stream.played({ turnId: 't2', seq: 0, complete: false });
  stream.cancel('Brad interrupted.');
  assert.ok(sent.some(m => m.type === 'voice_stop' && m.turnId === 't2'));
  await settleQueue(session);
  assert.ok(engine.calls.length < 4, 'queued phrases are never generated');
  // A late report from the stage still lands.
  session.settle();
  const { summary } = records[0];
  assert.equal(summary.outcome, 'cancelled');
  assert.equal(summary.interrupted, true);
  assert.equal(summary.playedText, '', 'an interrupted phrase does not count as completed dialogue');
  assert.equal(summary.phrases[0].status, 'interrupted');
  assert.ok(summary.phrases.some(p => p.status === 'unspoken'));
  assert.equal(stream.active, null);
});

test('the stage only confirms complete phrases after synthesis and playback both finish', () => {
  const element = { addEventListener() {} };
  const reports = [];
  const voice = new StageVoice(element, element, () => {}, () => {}, event => reports.push(event));
  const sources = [];
  voice.enabled = true;
  voice.context = {
    currentTime: 0,
    createBuffer: () => ({ duration: 1, getChannelData: () => new Float32Array(1) }),
    createBufferSource() {
      const source = { connect() {}, start() {}, stop() {} };
      sources.push(source);
      return source;
    },
  };
  const chunk = turnId => voice.streamChunk({ turnId, seq: 0, rate: 48000, pcm: 'AAA=' });
  chunk('incomplete');
  voice.context.currentTime = 2;
  sources[0].onended();
  voice.stopStream('incomplete');
  assert.deepEqual(reports.map(report => [report.turnId, report.complete]), [['incomplete', false]]);

  chunk('complete');
  voice.streamPhraseEnd({ turnId: 'complete', seq: 0 });
  assert.equal(reports.length, 1, 'the synthesis marker alone is insufficient');
  voice.context.currentTime = 4;
  sources[1].onended();
  assert.deepEqual(reports.map(report => [report.turnId, report.complete]), [['incomplete', false], ['complete', true]]);
  voice.stopStream('complete');
  assert.equal(reports.length, 2, 'stopping after a completed phrase does not report twice');
});

test('an engine failure before any audio falls back to the clip voice once, with the whole reply', async () => {
  const { stream, sent, fallbacks } = harness({ failOn: () => true });
  const session = stream.begin({ id: 't3' });
  session.push('First bit. Second');
  await settleQueue(session);
  assert.deepEqual(fallbacks, [], 'waits for the whole reply');
  session.finish('First bit. Second bit.');
  await settleQueue(session);
  assert.deepEqual(fallbacks, ['First bit. Second bit.']);
  assert.ok(sent.some(m => m.type === 'voice_end' && m.reason === 'fallback'));
});

test('an engine failure after Steve started talking ends speech for the turn instead of repeating it', async () => {
  const { stream, sent, fallbacks, records } = harness({ failOn: (_, call) => call === 2 });
  const session = stream.begin({ id: 't4' });
  session.finish('One. Two. Three.');
  await settleQueue(session);
  assert.deepEqual(fallbacks, []);
  assert.ok(sent.some(m => m.type === 'voice_stop' && m.turnId === 't4'));
  session.settle();
  const { summary } = records[0];
  assert.equal(summary.outcome, 'engine_failed');
  assert.deepEqual(summary.phrases.map(p => p.status), ['unplayed', 'failed', 'unspoken']);
});

test('a new turn cancels the one still speaking', () => {
  const { stream, sent } = harness();
  stream.begin({ id: 'a' });
  stream.begin({ id: 'b' });
  assert.ok(sent.some(m => m.type === 'voice_stop' && m.turnId === 'a'));
  assert.equal(stream.active.turn.id, 'b');
});

test('the engine starts with Vulkan and streams PCM using the locked voice', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-voice-test-'));
  t.after(() => fs.rmSync(workDir, { recursive: true, force: true }));
  const pcm = Buffer.from([1, 0, 2, 0]);
  let body;
  const fetchFn = async (url, init) => {
    if (url.endsWith('/v1/models')) return { json: async () => ({ data: [{ id: 'steve', loaded: true }] }) };
    body = JSON.parse(init.body);
    const frames = [
      `data: ${JSON.stringify({ type: 'speech.audio.delta', audio: pcm.toString('base64') })}\n\n`,
      'data: {"type":"speech.audio.done"}\n\n', 'data: [DONE]\n\n'];
    return { ok: true, body: (async function* () { for (const f of frames) yield new TextEncoder().encode(f); })() };
  };
  const child = { once() {}, kill() {} };
  const engine = createVoiceEngine({
    found: { binary: 'x', engineDir: workDir, libDirs: [], modelDir: workDir, sample: 'ref.wav', sampleText: 'hi chat' },
    fetchFn, spawnFn: () => child, cleanup: () => {}, backend: 'vulkan', workDir,
  });
  assert.equal(await engine.start(), true);
  t.after(() => engine.stop());
  const config = JSON.parse(fs.readFileSync(path.join(workDir, 'server.json'), 'utf8'));
  assert.equal(config.backend, 'vulkan');
  const out = [];
  for await (const part of engine.speak('[laughing] Hi', { style: 'amused' })) out.push(part);
  assert.deepEqual(Buffer.concat(out), pcm);
  assert.equal(body.input, '(amused)[laughing] Hi');
  assert.equal(body.voice_ref, 'ref.wav');
  assert.equal(body.reference_text, 'hi chat');
  assert.equal(body.seed, 11);
});
