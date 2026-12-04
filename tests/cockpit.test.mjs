import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readSseEvents } from '../public/js/sse.js';
import { PerformanceControls } from '../public/js/performance-controls.js';
import { SteveSidebar } from '../public/js/steve-sidebar.js';
import { StarterControls } from '../public/js/starter-controls.js';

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
  removeAttribute(name) { delete this[name]; }
  querySelectorAll() { return []; }
  focus() {}
}

test('cockpit streams previews and thinking, keeps controls consistent, and handles interruption', async () => {
  const elements = new Map();
  const el = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  let brain = { llm: { thinkingEnabled: true }, stmTurns: [], proposals: [], facts: [], dreams: [], receipts: [],
    identityContext: 'Fixture identity notes',
    activity: { activity_id: 'open_conversation', activity_context_id: 'first', label: 'Open Conversation', context: { summary: 'Open conversation.', data: {} } },
    activities: [{ id: 'open_conversation', label: 'Open Conversation', actions: [] }, { id: 'premise_deck', label: 'Premise Deck', version: 3, canOpen: true, actions: [{ id: 'draw', label: 'Draw premise' }] }, { id: 'conversation_starters', version: 1, topicOptions: { defaults: ['space'], topics: [{ id: 'space', label: 'Space', count: 10 }] } }] };
  let controller;
  let chatCalls = 0;
  let sent;
  const activityCalls = [];
  const clearCalls = [];
  const frames = new Map(); let frameId = 0;
  class Socket { static OPEN = 1; addEventListener() {} }
  const ctx = vm.createContext({
    readSseEvents, PerformanceControls, SteveSidebar, StarterControls, console, setTimeout, WebSocket: Socket,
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
        if (body.action === 'draw' || body.payload?.draw) Object.assign(data, { premise_id: 'test-card', premise: 'All coffee mugs should have names.' });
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
  ctx.renderBrain({ ...brain, affect: { mood: 'irritated', valence: -0.3, arousal: 0.62, irritation: 0.8 } });
  assert.equal(el('steve-mood').textContent, 'Irritated');
  assert.equal(el('steve-affect').hidden, false);
  assert.equal(el('steve-outlook-meter').value, -0.3);
  assert.equal(el('steve-outlook-value').textContent, '-0.30');
  assert.equal(el('steve-energy-meter').value, 0.62);
  assert.equal(el('steve-edge-meter').value, 0.8);
  el('steve-sidebar-toggle').listeners.click();
  assert.equal(el('steve-sidebar-toggle')['aria-expanded'], 'true');
  ctx.renderBrain(brain);
  assert.equal(el('steve-affect').hidden, true, 'a snapshot without affect hides stale values');
  assert.equal(el('thinking-options').hidden, false);
  assert.equal(el('toggle-thinking').checked, true);
  el('chat-input').value = 'A new stream idea';
  const pending = ctx.sendChat();
  await ctx.sendChat();
  assert.equal(chatCalls, 1, 'double-submit stays disabled');
  assert.equal(sent.thinking, true);
  assert.equal(sent.opening_context_id, undefined);
  assert.equal(sent.message, 'A new stream idea');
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
  ctx.showView('reactions');
  assert.equal(el('settings-panel').hidden, true);
  assert.equal(el('reactions-panel').hidden, false);
  assert.equal(el('conversation').hidden, true);
  ctx.showView('starters');
  assert.equal(el('reactions-panel').hidden, true);
  assert.equal(el('conversation').hidden, true);
  assert.equal(el('starters-panel').hidden, false);
  ctx.showView('chat');
  assert.equal(el('starters-panel').hidden, true);
  assert.equal(el('conversation').hidden, false);
  assert.equal(el('chat-live').hidden, false, 'tab changes keep the stream in the same composer');
  assert.equal(el('live-dialogue').textContent, 'We could try ');
  brain = { ...brain, affect: { mood: 'warm', valence: 0.53, arousal: 0.41, irritation: 0.05 }, stmTurns: [{ id: 1, role: 'user', content: 'A new stream idea' }, { id: 2, role: 'assistant', pose: 'happy', content: 'We could try a hoodie courtroom.' }], receipts: [{ kind: 'chat_turn', turnIds: [1, 2], reasoningText: 'Consider a hoodie bit.' }] };
  ctx.renderBrain(brain); // websocket update arriving before the final HTTP event
  assert.equal(el('chat-live').hidden, false);
  assert.equal(el('steve-affect').hidden, false);
  assert.equal(el('steve-outlook-meter').value, 0.53);
  assert.equal(el('steve-energy-value').textContent, '0.41');
  assert.equal(el('steve-edge-value').textContent, '0.05');
  emit('done', { ok: true, pose: 'happy', gateDecision: 'ACCEPT', receipt: { finishReason: 'stop' }, brain });
  controller.close(); await pending;
  assert.equal(el('chat-input').value, '');
  assert.equal(el('send-chat-btn').disabled, false);
  assert.equal(el('chat-live').hidden, true);
  assert.equal(el('thinking-text').textContent, 'Consider a hoodie bit.');
  assert.equal(el('chat-log').children.length, 2);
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

  ctx.showView('starters');
  el('starter-format').value = 'premise_deck';
  el('starter-format').listeners.change();
  assert.equal(el('draw-order-options').hidden, false);
  ctx.showView('chat');
  const automatic = el('starter-draw').listeners.click();
  await paint();
  assert.equal(chatCalls, 3, 'the draw requests one streamed opening');
  assert.equal(sent.opening_context_id, brain.activity.activity_context_id);
  assert.equal(sent.message, undefined);
  assert.equal(sent.thinking, false);
  assert.equal(el('starter-draw').disabled, true);
  assert.equal(el('starter-repeat').disabled, true);
  assert.equal(el('live-user-label').textContent, 'Defend a Position');
  assert.equal(el('starter-question').textContent, 'All coffee mugs should have names.');
  assert.equal(activityCalls[0].payload.draw, true);
  emit('dialogue', { text: 'Obviously mugs deserve names.' });
  emit('done', { ok: true, pose: 'happy', gateDecision: 'ACCEPT', brain });
  controller.close();
  await automatic;
  assert.equal(el('chat-input').value, 'Try another idea', 'auto-opening preserves the operator draft');
  assert.equal(el('starter-draw').disabled, false);

  const callsBeforeResend = activityCalls.length;
  const currentCardContext = brain.activity.activity_context_id;
  const resend = el('starter-repeat').listeners.click();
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

  await el('starter-reset').listeners.click();
  assert.equal(activityCalls.at(-1).activity_id, 'premise_deck');
  assert.equal(activityCalls.at(-1).payload.order, 'test');
  assert.equal(el('starter-current').hidden, true);
  assert.equal(chatCalls, 4, 'deck reset waits for a draw');
});

test('Starters draws and asks Steve to open the exact card', async () => {
  const elements = new Map();
  const get = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  const commands = [];
  const requests = [];
  const ui = new StarterControls({ getElementById: get, createElement: () => new Element(), createTextNode: text => ({ textContent: text }) }, {
    changeActivity: async command => { commands.push(command); return { activity_context_id: 'card' }; },
    ask: contextId => requests.push(contextId),
  });
  const definition = { id: 'conversation_starters', version: 1, canOpen: true, topicOptions: {
    defaults: ['space'], topics: [{ id: 'space', label: 'Space', count: 10 }, { id: 'governance', label: 'Governance', count: 10 }],
  } };
  ui.render({ activities: [definition], activity: { activity_id: 'open_conversation' } });
  assert.equal(get('starter-topic-count').textContent, '1 selected · 10 questions');
  await get('starter-draw').listeners.click();
  assert.deepEqual(commands, [{ activity_id: 'conversation_starters', payload: { topic_ids: ['space'], draw: true } }]);
  assert.deepEqual(requests, ['card']);
  const card = { question_id: 'steve-space-001', question: 'A space question?', topic_label: 'Space', draw_number: 1, deck_size: 10,
    remaining_count: 9, topic_ids: ['space'] };
  ui.render({ activities: [definition], activity: { activity_id: 'conversation_starters', activity_run_id: 'run', activity_context_id: 'card',
    context: { data: card } }, starterDraws: [card] });
  assert.equal(get('starter-question').textContent, 'A space question?');
  assert.equal(get('starter-progress').textContent, '1 of 10 drawn');
  assert.equal(get('starter-history').children.length, 1);
  get('starter-repeat').listeners.click();
  assert.deepEqual(requests, ['card', 'card']);
});
