import test from 'node:test';
import assert from 'node:assert/strict';
import { readSseEvents } from '../public/js/sse.js';
import { extractDialoguePreview } from '../server/dialogue-preview.mjs';
import { extractJsonProposal } from '../server/llm.mjs';

function byteStream(text) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({ start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  } });
}

test('SSE handles split UTF-8, CRLF, comments, multiple data lines and EOF', async () => {
  const body = byteStream(': keepalive\r\nevent: dialogue\r\ndata: hello 😸\r\ndata: world\r\n\r\nevent: done\rdata: {}');
  const events = [];
  for await (const event of readSseEvents(body)) events.push(event);
  assert.deepEqual(events, [{ event: 'dialogue', data: 'hello 😸\nworld' }, { event: 'done', data: '{}' }]);
});

test('dialogue previews remain a clean prefix across every envelope split', () => {
  const text = 'Hey "Brad"!\nUse \\ here, and ```json\n{"demo":true}\n``` 😸';
  const raw = '```json\n' + JSON.stringify({ nested: { response: 'wrong' }, response: text, pose: 'annoyed', affect_shift: {} }) + '\n```';
  let previous = '';
  for (let i = 0; i <= raw.length; i++) {
    const preview = extractDialoguePreview(raw.slice(0, i));
    assert.ok(text.startsWith(preview), JSON.stringify(preview));
    assert.ok(preview.startsWith(previous));
    previous = preview;
  }
  assert.equal(previous, text);
  assert.equal(extractJsonProposal(raw).parsed.response, text);
  assert.equal(extractJsonProposal(JSON.stringify({ response: text, pose: 'speaking' })).parsed.response, text);
});

test('preview withholds incomplete escapes and skips reasoning and nested fields', () => {
  assert.equal(extractDialoguePreview('{"response":"hi\\uD83D'), 'hi');
  assert.equal(extractDialoguePreview('{"response":"hi\\uD83D\\uDE38'), 'hi😸');
  assert.equal(extractDialoguePreview('{"response":"a\\'), 'a');
  assert.equal(extractDialoguePreview('{"pose":"annoyed","nested":{"response":"wrong"}}'), '');
  assert.equal(extractDialoguePreview('<think>{"response":"private"}'), '');
  assert.equal(extractDialoguePreview('<think>private</think>\n{"reply":"Hello'), 'Hello');
  assert.equal(extractDialoguePreview('plain unfinished prose'), '');
});

