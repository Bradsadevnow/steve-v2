import test from 'node:test';
import { AudioLipSync } from '../public/js/lip-sync.js';

test('lip sync reads the playing audio clock, separates mouth shapes, and closes on silence', () => {
  let reads = 0;
  let sound = [730, 1200];
  const sampleRate = 48000;
  const analyser = {
    fftSize: 2048,
    frequencyBinCount: 1024,
    getFloatTimeDomainData(buffer) {
      reads++;
      buffer.fill(sound ? 0.14 : 0);
    },
    getFloatFrequencyData(buffer) {
      for (let i = 0; i < buffer.length; i++) {
        const frequency = i * sampleRate / this.fftSize;
        buffer[i] = Math.max(-95, -16 - Math.abs(frequency - sound[0]) * 0.23, -15 - Math.abs(frequency - sound[1]) * 0.13);
      }
    },
  };
  const sync = new AudioLipSync(analyser, sampleRate);
  const dominant = weights => Object.entries(weights).sort((a, b) => b[1] - a[1])[0][0];
  assert.equal(dominant(sync.read(0)), 'aa');
  sync.read(0.01);
  assert.equal(reads, 1);
  for (const [i, [shape, formants]] of [['ih', [310, 2250]], ['ou', [300, 850]], ['ee', [510, 1930]], ['oh', [470, 990]]].entries()) {
    sound = formants;
    assert.equal(dominant(sync.read((i + 1) * 0.1)), shape);
  }
  sound = null;
  assert.ok(Object.values(sync.read(0.6)).every(weight => weight === 0));
  sound = [310, 2250];
  assert.equal(dominant(sync.read(0.15)), 'ih', 'seeking backward reads the new audio frame');
});
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { synthesizeOpenAiSpeech } from '../server/speech.mjs';

const config = { apiKey: 'fixture-cloud-key', voiceModel: 'gpt-realtime-2.1-mini', voice: 'cedar' };

function voiceFixture() {
  const socket = new EventEmitter();
  const sent = [];
  let closed = false;
  let terminated = false;
  socket.send = raw => sent.push(JSON.parse(raw));
  socket.close = () => { closed = true; };
  socket.terminate = () => { terminated = true; };
  return {
    connect(url, options) {
      assert.equal(url.href, 'wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini');
      assert.equal(options.headers.Authorization, 'Bearer fixture-cloud-key');
      return socket;
    },
    event(data) { socket.emit('message', JSON.stringify(data)); },
    sent,
    get closed() { return closed; },
    get terminated() { return terminated; },
  };
}

test('OpenAI speech sends only the approved line and returns a stage-compatible WAV', async () => {
  const fixture = voiceFixture();
  const text = 'A tomato is just a salad with a PR team.';
  const voice = synthesizeOpenAiSpeech(text, config, { connect: fixture.connect });
  fixture.event({ type: 'session.created' });
  assert.equal(fixture.sent.length, 1);
  const { response } = fixture.sent[0];
  assert.equal(fixture.sent[0].type, 'response.create');
  assert.equal(response.conversation, 'none');
  assert.deepEqual(response.input, [{ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }]);
  assert.deepEqual(response.output_modalities, ['audio']);
  assert.equal(response.audio.output.voice, 'cedar');
  const samples = Buffer.from([128, 2, 0, 1]);
  for (const chunk of [samples.subarray(0, 2), samples.subarray(2)]) {
    fixture.event({ type: 'response.output_audio.delta', delta: chunk.toString('base64') });
  }
  fixture.event({ type: 'response.done', response: { status: 'completed' } });
  const wav = await voice;
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(40), samples.length);
  assert.deepEqual(wav.subarray(44), samples);
  assert.equal(fixture.closed, true);
});

test('muting cancels OpenAI synthesis and incomplete audio is never returned', async () => {
  const cancelled = voiceFixture();
  const controller = new AbortController();
  const pending = synthesizeOpenAiSpeech('This line was muted.', config, { connect: cancelled.connect, signal: controller.signal });
  cancelled.event({ type: 'session.created' });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(cancelled.terminated, true);

  const interrupted = voiceFixture();
  const partial = synthesizeOpenAiSpeech('This line was interrupted.', config, { connect: interrupted.connect });
  interrupted.event({ type: 'session.created' });
  interrupted.event({ type: 'response.output_audio.delta', delta: 'AAA=' });
  interrupted.event({ type: 'response.done', response: { status: 'incomplete' } });
  await assert.rejects(partial, /did not finish/);
  assert.equal(interrupted.terminated, true);
});
