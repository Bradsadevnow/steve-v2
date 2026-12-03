import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readSseEvents } from '../public/js/sse.js';
import { StageVoice } from '../public/js/stage-voice.js';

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
  let brain = { llm: { thinkingEnabled: true }, stmTurns: [], proposals: [], facts: [], dreams: [], receipts: [],
    identityContext: 'Fixture identity notes',
    activity: { activity_id: 'open_conversation', activity_context_id: 'first', label: 'Open Conversation', context: { summary: 'Open conversation.', data: {} } },
    activities: [{ id: 'open_conversation', label: 'Open Conversation', actions: [] }, { id: 'premise_deck', label: 'Premise Deck', version: 3, canOpen: true, actions: [{ id: 'draw', label: 'Draw premise' }] }] };
  let controller;
  let chatCalls = 0;
  let sent;
  const activityCalls = [];
  const clearCalls = [];
  const frames = new Map(); let frameId = 0;
  class Socket { static OPEN = 1; addEventListener() {} }
  const ctx = vm.createContext({
    readSseEvents, StageVoice, console, setTimeout, WebSocket: Socket,
    location: { protocol: 'http:', host: 'test' }, window: { addEventListener() {} },
    document: { getElementById: el, querySelectorAll: () => [], createElement: () => new Element(), createTextNode: text => ({ textContent: text }) },
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    async fetch(url, options) {
      const body = JSON.parse(options.body);
      if (url === '/api/llm/config') {
        brain = { ...brain, llm: { ...brain.llm, ...body } };
        return Response.json({ ok: true, brain });
      }
      if (url === '/api/chat/clear') {
        clearCalls.push(body);
        brain = { ...brain, stmTurns: [] };
        return Response.json({ ok: true, brain, archiveId: body.disposition === 'saved_for_training' ? 1 : null });
      }
      if (url === '/api/activity') {
        assert.equal(body.expected_context_id, brain.activity.activity_context_id);
        activityCalls.push(body);
        const id = body.end ? 'open_conversation' : body.activity_id || brain.activity.activity_id;
        const data = body.action ? { ...brain.activity.context.data } : { draw_order: body.payload?.order };
        if (body.action === 'draw') Object.assign(data, { premise_id: 'test-card', premise: 'All coffee mugs should have names.' });
        if (body.action === 'challenge') data.challenge = body.payload.text;
        brain = { ...brain, activity: { activity_id: id, activity_context_id: `context-${activityCalls.length}`,
          label: brain.activities.find(d => d.id === id).label, context: { data } } };
        return Response.json({ ok: true, brain, activity: brain.activity });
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
  ctx.showView('memory');
  assert.equal(el('memory-panel').hidden, false);
  assert.equal(el('settings-panel').hidden, true);
  assert.equal(el('conversation').hidden, true);
  assert.equal(el('identity-preview').value, 'Fixture identity notes');
  ctx.showView('settings');
  assert.equal(el('memory-panel').hidden, true);
  assert.equal(el('settings-panel').hidden, false);
  ctx.showView('deck');
  assert.equal(el('conversation').hidden, false);
  assert.equal(el('deck-panel').hidden, false);
  assert.equal(el('chat-live').hidden, false, 'tab changes keep the stream in the same composer');
  assert.equal(el('live-dialogue').textContent, 'We could try ');
  brain = { ...brain, stmTurns: [{ id: 1, role: 'user', content: 'A new stream idea' }, { id: 2, role: 'assistant', pose: 'happy', content: 'We could try a hoodie courtroom.' }], receipts: [{ kind: 'chat_turn', turnIds: [1, 2], reasoningText: 'Consider a hoodie bit.' }] };
  ctx.renderBrain(brain); // websocket update arriving before the final HTTP event
  assert.equal(el('chat-live').hidden, false);
  emit('done', { ok: true, pose: 'happy', gateDecision: 'ACCEPT', receipt: { finishReason: 'stop' }, brain });
  controller.close(); await pending;
  assert.equal(el('chat-input').value, '');
  assert.equal(el('send-chat-btn').disabled, false);
  assert.equal(el('chat-live').hidden, true);
  assert.equal(el('thinking-text').textContent, 'Consider a hoodie bit.');
  assert.equal(el('chat-log').children.length, 2);
  el('chat-input').value = 'A draft argument';
  el('draw-order').value = 'test';
  el('steve-opens').checked = false;
  await el('activity-draw').listeners.click();
  assert.equal(chatCalls, 1, 'drawing silently when Steve opens is off');
  assert.deepEqual(activityCalls.map(c => c.action || c.activity_id), ['premise_deck', 'draw']);
  assert.equal(activityCalls[0].payload.order, 'test');
  assert.equal(el('draw-next-label').hidden, false);
  assert.equal(el('draw-order-options').hidden, true);
  assert.equal(el('activity-label').textContent, 'Premise Deck');
  assert.equal(el('activity-context').textContent, 'All coffee mugs should have names.');
  assert.equal(el('challenge-panel').hidden, false);
  assert.equal(el('toggle-thinking').checked, true);
  assert.equal(el('chat-log').children.length, 2);
  assert.equal(el('chat-input').value, 'A draft argument');
  el('challenge-input').value = 'What about paper cups?';
  await el('challenge-form').listeners.submit({ preventDefault() {} });
  assert.match(el('activity-challenge').textContent, /paper cups/);
  ctx.showView('chat');
  assert.equal(el('deck-panel').hidden, true);
  assert.equal(el('activity-label').hidden, false, 'chat shows that the deck remains active');
  assert.equal(activityCalls.length, 3, 'tab changes do not change the activity');
  assert.equal(el('chat-input').value, 'A draft argument');
  await ctx.changeActivity({ end: true });
  assert.equal(el('activity-end').hidden, true);
  assert.equal(el('activity-resend').hidden, true);
  assert.equal(el('draw-next-label').hidden, true);
  assert.equal(el('draw-order-options').hidden, false);
  assert.equal(el('activity-label').hidden, true);
  el('toggle-thinking').checked = false; await ctx.setThinking();
  assert.equal(brain.llm.thinkingEnabled, false);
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

  ctx.showView('deck');
  el('steve-opens').checked = true;
  const automatic = el('activity-draw').listeners.click();
  await paint();
  assert.equal(chatCalls, 3, 'the draw requests one streamed opening');
  assert.equal(sent.opening_context_id, brain.activity.activity_context_id);
  assert.equal(sent.message, undefined);
  assert.equal(sent.thinking, false);
  assert.equal(el('activity-draw').disabled, true);
  assert.equal(el('activity-resend').disabled, true);
  assert.equal(el('live-user-label').textContent, 'Premise Deck');
  emit('dialogue', { text: 'Obviously mugs deserve names.' });
  emit('done', { ok: true, pose: 'happy', gateDecision: 'ACCEPT', brain });
  controller.close();
  await automatic;
  assert.equal(el('chat-input').value, 'Try another idea', 'auto-opening preserves the operator draft');
  assert.equal(el('activity-draw').disabled, false);

  const callsBeforeResend = activityCalls.length;
  const currentCardContext = brain.activity.activity_context_id;
  el('steve-opens').checked = false;
  const resend = el('activity-resend').listeners.click();
  assert.equal(chatCalls, 4);
  assert.equal(sent.opening_context_id, currentCardContext);
  assert.equal(activityCalls.length, callsBeforeResend, 'resend does not change the activity');
  emit('done', { ok: true, pose: 'happy', gateDecision: 'ACCEPT', brain });
  controller.close();
  await resend;
  assert.equal(el('chat-input').value, 'Try another idea');

  await el('save-exchange').listeners.click();
  assert.equal(clearCalls[0].disposition, 'saved_for_training');
  assert.equal(clearCalls[0].expected_turn_id, 2);
  assert.equal(brain.activity.activity_context_id, currentCardContext);
  assert.equal(el('chat-input').value, 'Try another idea');
  assert.equal(el('chat-status').textContent, 'Saved for training. Chat cleared.');

  brain = { ...brain, stmTurns: [{ id: 3, role: 'user', content: 'This can go.' }] };
  ctx.renderBrain(brain);
  await el('bin-exchange').listeners.click();
  assert.equal(clearCalls[1].disposition, 'binned');
  assert.equal(clearCalls[1].expected_turn_id, 3);
  assert.equal(el('chat-status').textContent, 'Exchange binned.');

  await el('activity-reset').listeners.click();
  assert.equal(activityCalls.at(-1).activity_id, 'premise_deck');
  assert.equal(activityCalls.at(-1).payload.order, 'test');
  assert.equal(el('draw-next-label').hidden, true);
  assert.equal(chatCalls, 4, 'deck reset waits for a draw');
});
