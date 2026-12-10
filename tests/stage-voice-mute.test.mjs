import test from 'node:test';
import assert from 'node:assert/strict';
import { createStageSpeech } from '../server/speech.mjs';

const socket = () => ({ readyState: 1, sent: [], send(raw) { this.sent.push(JSON.parse(raw)); } });
const last = ws => ws.sent.filter(msg => msg.type === 'stage_voice_state').at(-1);

test('one mute for Steve’s voice: either button mutes him, and a stage that reconnects does not unmute him', () => {
  const states = [];
  const speech = createStageSpeech({ available: true, synthesize: async () => Buffer.alloc(0), onState: state => states.push(state) });
  const stage = socket();
  speech.setEnabled(stage, true, { claim: true });
  assert.equal(last(stage).enabled, true, 'a stage claims the voice on load');

  speech.setMuted(true); // the cockpit's Stage Voice button
  assert.equal(last(stage).enabled, false);
  assert.equal(last(stage).muted, true, 'the stage hears the mute too, so its button says Unmute Steve');
  assert.equal(states.at(-1).enabled, false, 'and the cockpit button shows Off');

  speech.disconnect(stage);
  const again = socket();
  speech.setEnabled(again, true, { claim: true });
  assert.equal(last(again).enabled, false, 'a reloaded stage takes the voice but stays muted');
  assert.equal(speech.getOwner(), again);

  speech.setEnabled(again, true); // the stage's own button, clicked
  assert.equal(last(again).enabled, true, 'clicking the stage button unmutes for everyone');
  assert.equal(states.at(-1).enabled, true);
});

test('a stage that loads never steals the voice from the stage in view, but a click does', () => {
  const speech = createStageSpeech({ available: true, synthesize: async () => Buffer.alloc(0) });
  const watched = socket();
  speech.setEnabled(watched, true, { claim: true });
  const stray = socket();
  speech.setEnabled(stray, true, { claim: true });
  assert.equal(speech.getOwner(), watched, 'a second stage loading keeps its hands off');
  assert.equal(last(stray).enabled, false);
  watched.visible = false;
  speech.setEnabled(stray, true, { claim: true });
  assert.equal(speech.getOwner(), stray, 'a stage out of view gives way to one in view');
  speech.setEnabled(watched, true);
  assert.equal(speech.getOwner(), watched, 'clicking a stage’s voice button takes it on purpose');
});

test('a stage that lets go of the voice keeps the mute', () => {
  const speech = createStageSpeech({ available: true, synthesize: async () => Buffer.alloc(0) });
  const resting = socket();
  speech.setEnabled(resting, true, { claim: true });
  speech.setMuted(true);
  speech.setEnabled(resting, false); // it rests, so it lets go
  assert.equal(speech.getOwner(), null);
  const cockpit = socket();
  speech.setEnabled(cockpit, true, { claim: true });
  assert.equal(last(cockpit).enabled, false, 'the stage that takes over is still muted');
});
