import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readSseEvents } from '../public/js/sse.js';

// Exercise the real cockpit handlers without opening a browser or sending a
// test conversation to the user's real memory. This does not test layout.
class Element {
  constructor() {
    this.children = []; this.dataset = {}; this.style = {}; this.value = '';
    this.textContent = ''; this.hidden = false; this.disabled = false; this.checked = false;
    this.classList = { toggle() {}, add() {}, remove() {} }; this.listeners = {};
  }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  append(...elements) { this.children.push(...elements); }
  appendChild(element) { this.children.push(element); }
  set innerHTML(value) { this.children = []; this.html = value; }
  get innerHTML() { return this.html || ''; }
  setAttribute(name, value) { this[name] = value; }
  querySelectorAll() { return []; }
  focus() {}
}

test('cockpit streams previews and thinking, keeps controls consistent, and handles interruption', async () => {
  const elements = new Map();
  const el = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  const modes = ['stream', 'collab'].map(mode => { const e = new Element(); e.dataset.chatMode = mode; return e; });
  let brain = { llm: { chatMode: 'collab', collabThinking: true }, stmTurns: [], proposals: [], facts: [], dreams: [], receipts: [] };
  let controller;
  let chatCalls = 0;
  let sent;
  const frames = new Map(); let frameId = 0;
  class Socket { static OPEN = 1; addEventListener() {} }
  const ctx = vm.createContext({
    readSseEvents, console, setTimeout, WebSocket: Socket,
    location: { protocol: 'http:', host: 'test' }, window: { addEventListener() {} },
    document: { getElementById: el, querySelectorAll: s => s === '[data-chat-mode]' ? modes : [], createElement: () => new Element(), createTextNode: text => ({ textContent: text }) },
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    async fetch(url, options) {
      const body = JSON.parse(options.body);
      if (url === '/api/llm/config') {
        brain = { ...brain, llm: { ...brain.llm, ...body } };
        return Response.json({ ok: true, brain });
      }
      assert.equal(url, '/api/chat'); chatCalls++; sent = body;
      return new Response(new ReadableStream({ start(c) { controller = c; } }), { headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  const source = fs.readFileSync(new URL('../public/js/controls.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '');
  vm.runInContext(source, ctx);
  ctx.renderBrain(brain);
  assert.equal(el('thinking-options').hidden, false);
  assert.equal(el('toggle-thinking').checked, true);
  el('chat-input').value = 'A new stream idea';
  const pending = ctx.sendChat();
  await ctx.sendChat();
  assert.equal(chatCalls, 1, 'double-submit stays disabled');
  assert.equal(sent.thinking, true);
  assert.equal(sent.stream, true);
  assert.equal(el('send-chat-btn').disabled, true);
  const emit = (event, data) => controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  const paint = async () => { await new Promise(resolve => setImmediate(resolve)); for (const fn of [...frames.values()]) fn(); };
  emit('thinking', { delta: 'Consider a hoodie bit.' });
  emit('dialogue', { text: 'We could try ' });
  await paint();
  assert.equal(el('thinking-text').textContent, 'Consider a hoodie bit.');
  assert.equal(el('thinking-panel').hidden, false);
  assert.equal(el('live-dialogue').textContent, 'We could try ');
  assert.equal(el('chat-live').hidden, false);
  brain = { ...brain, stmTurns: [{ role: 'user', content: 'A new stream idea' }, { role: 'assistant', pose: 'happy', content: 'We could try a hoodie courtroom.' }], receipts: [{ kind: 'chat_turn', reasoningText: 'Consider a hoodie bit.' }] };
  ctx.renderBrain(brain); // websocket update arriving before the final HTTP event
  assert.equal(el('chat-live').hidden, false);
  emit('done', { ok: true, pose: 'happy', gateDecision: 'ACCEPT', receipt: { finishReason: 'stop' }, brain });
  controller.close(); await pending;
  assert.equal(el('chat-input').value, '');
  assert.equal(el('send-chat-btn').disabled, false);
  assert.equal(el('chat-live').hidden, true);
  assert.equal(el('thinking-text').textContent, 'Consider a hoodie bit.');
  assert.equal(el('chat-log').children.length, 2);
  await ctx.setChatMode('stream');
  assert.equal(el('thinking-options').hidden, true);
  assert.equal(el('thinking-panel').hidden, true);
  await ctx.setChatMode('collab');
  el('toggle-thinking').checked = false; await ctx.setThinking();
  assert.equal(brain.llm.collabThinking, false);
  el('chat-input').value = 'Try another idea';
  const interrupted = ctx.sendChat();
  emit('dialogue', { text: 'unfinished' });
  emit('error', { error: 'Connection interrupted.' }); controller.close();
  await interrupted;
  assert.match(el('chat-error').textContent, /Connection interrupted/);
  assert.equal(el('chat-input').value, 'Try another idea');
  assert.equal(el('chat-live').hidden, true);
  assert.equal(el('send-chat-btn').disabled, false);
  assert.equal(el('chat-log').children.length, 2, 'partial reply is not a saved bubble');
});
