import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { readSseEvents } from '../public/js/sse.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

test('cockpit API streams drafts, commits once, persists thinking, and aborts cleanly', async (t) => {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-stream-test-'));
  fs.cpSync(path.join(repo, 'server'), path.join(root, 'server'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public/js'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'public/js/sse.js'), path.join(root, 'public/js/sse.js'));
  fs.copyFileSync(path.join(repo, 'package.json'), path.join(root, 'package.json'));
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  fs.mkdirSync(path.join(root, 'data'));
  const requests = [];
  let abortedModel = false;
  const model = http.createServer(async (req, res) => {
    let input = '';
    for await (const chunk of req) input += chunk;
    const body = JSON.parse(input);
    requests.push(body);
    const text = body.messages.at(-1).content;
    const response = JSON.stringify({ response: 'Hello "Brad" 😸\nA live reply.', pose: 'happy', affect_shift: { valence: 0.1 }, memory_nominations: [] });
    if (!body.stream) return res.end(JSON.stringify({ choices: [{ message: { content: response }, finish_reason: 'stop' }] }));
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const emit = data => res.write(`data: ${JSON.stringify(data)}\n\n`);
    if (body.enable_thinking) emit({ choices: [{ delta: { reasoning_content: 'Explore a stream idea.' } }] });
    emit({ choices: [{ delta: { content: response.slice(0, 24) } }] });
    if (text.includes('abort-case')) {
      res.on('close', () => { abortedModel = true; });
      return;
    }
    await delay(80);
    if (text.includes('broken-case')) return res.end();
    emit({ choices: [{ delta: { content: response.slice(24) } }] });
    emit({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { completion_tokens: 50 } });
    res.end('data: [DONE]\n\n');
  });
  model.listen(0, '127.0.0.1'); await once(model, 'listening');
  fs.writeFileSync(path.join(root, 'data/llm_config.json'), JSON.stringify({ baseUrl: `http://127.0.0.1:${model.address().port}/v1`, model: 'mock', collabThinking: true, autoSleep: false }));
  // Reserve an available port, then hand it to the isolated app process.
  const reservation = http.createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
  const app = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; app.stdout.on('data', b => { logs += b; }); app.stderr.on('data', b => { logs += b; });
  t.after(async () => { app.kill(); await once(app, 'exit').catch(() => {}); model.closeAllConnections(); await new Promise(resolve => model.close(resolve)); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100 && !logs.includes('server listening'); i++) await delay(25);
  assert.match(logs, /server listening/, logs);
  const post = (route, body, signal) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  async function chat(body) {
    const events = [];
    const before = (await (await fetch(base + '/api/state')).json()).state.updatedAt;
    const res = await post('/api/chat', { message: 'hello', stream: true, ...body });
    for await (const event of readSseEvents(res.body)) {
      const data = JSON.parse(event.data); events.push({ event: event.event, data });
      if (event.event === 'dialogue' && events.filter(e => e.event === 'dialogue').length === 1) {
        const state = (await (await fetch(base + '/api/state')).json()).state;
        assert.equal(state.updatedAt, before, 'draft must not move the stage');
      }
    }
    return events;
  }
  const stream = await chat({ mode: 'stream', thinking: true });
  assert.equal(requests.at(-1).enable_thinking, false);
  assert.ok(!stream.some(e => e.event === 'thinking'));
  assert.equal(stream.at(-1).event, 'done');
  assert.equal(stream.at(-1).data.pose, 'happy');
  assert.equal(stream.at(-1).data.brain.stmTurns.length, 2);
  assert.ok(stream.filter(e => e.event === 'dialogue').every(e => !e.data.text.includes('"pose"')));
  const collab = await chat({ mode: 'collab', thinking: true });
  assert.equal(requests.at(-1).enable_thinking, true);
  assert.equal(collab[0].event, 'thinking');
  assert.equal(collab.at(-1).data.receipt.reasoningText, 'Explore a stream idea.');
  assert.ok(collab.at(-1).data.brain.stmTurns.every(x => !x.content.includes('Explore a stream idea.')));
  await post('/api/llm/config', { collabThinking: false });
  const fast = await chat({ mode: 'collab' });
  assert.equal(requests.at(-1).enable_thinking, false);
  assert.equal(fast.at(-1).data.brain.llm.collabThinking, false);
  const legacy = await (await post('/api/chat', { message: 'legacy', mode: 'stream' })).json();
  assert.equal(legacy.ok, true);
  assert.equal(requests.at(-1).stream, false);
  const broken = await chat({ mode: 'stream', message: 'broken-case' });
  assert.equal(broken.at(-1).data.ok, false);
  assert.equal(broken.at(-1).data.gateDecision, 'DENY');
  assert.equal(broken.at(-1).data.pose, 'confused');
  await post('/api/pose', { pose: 'neutral' });
  const controller = new AbortController();
  const pending = await post('/api/chat', { message: 'abort-case', mode: 'stream', stream: true }, controller.signal);
  for await (const event of readSseEvents(pending.body)) {
    if (event.event === 'dialogue') { controller.abort(); break; }
  }
  for (let i = 0; i < 40 && !abortedModel; i++) await delay(25);
  assert.equal(abortedModel, true, 'disconnect must cancel model work');
  const state = (await (await fetch(base + '/api/state')).json()).state;
  assert.equal(state.activePose, 'neutral');
  const brain = (await (await fetch(base + '/api/brain')).json()).brain;
  assert.equal(brain.stmTurns.at(-1).role, 'user', 'no partial assistant turn may be committed');
  const empty = await chat({ message: '   ', mode: 'stream' });
  assert.equal(empty.at(-1).data.ok, false);
});
