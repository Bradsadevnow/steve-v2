import test from 'node:test';
import assert from 'node:assert/strict';
import { readShot, shotTokens, shotTurnText, withShot, SHOT_MARKER as SERVER_MARKER } from '../server/screenshot.mjs';
import { fitShot, shotTurnText as pageTurnText, SHOT_MARKER as PAGE_MARKER } from '../public/js/chat-shots.js';

const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

test('a screenshot is shrunk to Steve’s size, tall ones on their side so text stays readable', () => {
  assert.deepEqual(fitShot(1920, 1080), { width: 1280, height: 720 });
  assert.deepEqual(fitShot(1080, 2400), { width: 576, height: 1280 }, 'a phone screenshot fits 720×1280');
  assert.deepEqual(fitShot(640, 480), { width: 640, height: 480 }, 'small images are never blown up');
});

test('only real images get through, and they cost what OpenAI says', () => {
  assert.equal(readShot(null), null);
  assert.deepEqual(readShot({ data: jpeg, width: 1280, height: 720 }), { data: jpeg, width: 1280, height: 720 });
  assert.throws(() => readShot({ data: 'data:text/html;base64,PGI+' }), /not an image/);
  assert.throws(() => readShot({ data: `data:image/png;base64,${'A'.repeat(3_600_000)}` }), /too big/);
  // Measured against the API on 2026-12-10.
  assert.equal(shotTokens(800, 514), 510);
  assert.equal(shotTokens(1280, 720), 1104);
  assert.equal(shotTokens(1920, 1080), 2448);
});

test('the page and the server save a screenshot turn the same way', () => {
  assert.equal(PAGE_MARKER, SERVER_MARKER);
  assert.equal(shotTurnText(''), SERVER_MARKER, 'a screenshot alone is a whole message');
  assert.equal(shotTurnText('look 💀'), `${SERVER_MARKER} look 💀`);
  assert.equal(pageTurnText('look 💀'), shotTurnText('look 💀'));
});

test('the screenshot rides on Brad’s latest message, in the right shape for each API, or as a note for the local model', () => {
  const messages = [{ role: 'system', content: 'be Steve' }, { role: 'user', content: 'earlier' }, { role: 'assistant', content: 'hi' }, { role: 'user', content: 'look' }];
  const shot = { data: jpeg, width: 1280, height: 720 };
  const chat = withShot(messages, shot, { openAi: true });
  assert.deepEqual(chat[3].content, [{ type: 'text', text: 'look' }, { type: 'image_url', image_url: { url: jpeg, detail: 'high' } }]);
  assert.equal(chat[1].content, 'earlier', 'earlier messages stay text');
  assert.equal(messages[3].content, 'look', 'the history itself is not changed');
  const responses = withShot(messages, shot, { openAi: true, responses: true });
  assert.deepEqual(responses[3].content, [{ type: 'input_text', text: 'look' }, { type: 'input_image', image_url: jpeg, detail: 'high' }]);
  const local = withShot(messages, shot, { openAi: false });
  assert.match(local[3].content, /can't see images right now/);
  assert.equal(withShot(messages, null, { openAi: true }), messages);
});
