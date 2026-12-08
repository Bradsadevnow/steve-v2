import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { reactionFamilyOf } from '../server/reactions.mjs';
import { WHIMSY_GENRES_BY_FEELING } from '../server/tools/steve-boundary.mjs';

test('Steve names the conversation, the name and his feeling pick the bed music, and the saved conversation keeps it', async (t) => {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-name-test-'));
  fs.cpSync(path.join(repo, 'server'), path.join(root, 'server'), { recursive: true });
  fs.cpSync(path.join(repo, 'content'), path.join(root, 'content'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public/js'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'public/js/sse.js'), path.join(root, 'public/js/sse.js'));
  fs.copyFileSync(path.join(repo, 'package.json'), path.join(root, 'package.json'));
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  fs.mkdirSync(path.join(root, 'data'));

  // The fake model names the conversation when the message asks it to.
  const prompts = [];
  const model = http.createServer(async (req, res) => {
    let input = '';
    for await (const chunk of req) input += chunk;
    const body = JSON.parse(input);
    if (req.url === '/v1/audio/speech') { res.writeHead(503); return res.end(); }
    prompts.push(body.messages[0].content);
    const text = body.messages.at(-1).content;
    const title = text.startsWith('name:') ? text.slice(5) : '';
    const content = JSON.stringify({ response: 'Sure thing.', pose: 'happy', cues: [], title });
    res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  });
  model.listen(0, '127.0.0.1'); await once(model, 'listening');
  fs.writeFileSync(path.join(root, 'data/llm_config.json'), JSON.stringify({ baseUrl: `http://127.0.0.1:${model.address().port}/v1`, model: 'mock', autoSleep: false }));
  const reservation = http.createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
  const app = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { cwd: root, env: { ...process.env, STEVE_OPENAI_API_KEY: '', STEVE_VOICE_ENGINE: 'off', HOST: '127.0.0.1', PORT: String(port) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; app.stdout.on('data', b => { logs += b; }); app.stderr.on('data', b => { logs += b; });
  t.after(async () => { if (app.exitCode === null) { app.kill(); await once(app, 'exit').catch(() => {}); } model.closeAllConnections(); await new Promise(resolve => model.close(resolve)); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200 && !logs.includes('server listening'); i++) await delay(25);
  assert.match(logs, /server listening/, logs);
  const post = (route, body) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const chat = async message => {
    const reply = await (await post('/api/chat', { message, thinking: false })).json();
    assert.equal(reply.ok, true, `${reply.error}\n${logs}`);
    return reply;
  };
  const bed = async () => (await (await fetch(base + '/api/tools')).json()).whimsy;

  const before = await bed();
  const first = await chat('hello');
  assert.equal(first.conversationTitle, null);
  assert.equal(first.brain.conversationTitle, null);
  assert.match(prompts.at(-1), /This conversation has no name yet/);

  const named = await chat('name:“The Glass Ghost Ferry.”');
  assert.equal(named.renamed, true);
  assert.equal(named.brain.conversationTitle, 'The Glass Ghost Ferry');
  const scored = await bed();
  assert.equal(scored.phrase, 'The Glass Ghost Ferry', 'his name becomes the bed music seed');
  // No appraisal without an OpenAI key, so a resting Steve picks from any group; with a feeling, from its own.
  const group = WHIMSY_GENRES_BY_FEELING[reactionFamilyOf(named.reaction)] || Object.values(WHIMSY_GENRES_BY_FEELING).flat();
  assert.ok(group.includes(scored.genre), `${scored.genre} comes from the ${named.reaction ?? 'any'} group`);
  assert.notEqual(scored.genre, before.genre, 'a new name brings a different style');
  assert.equal(scored.volume, before.volume, 'the volume stays the operator’s');
  assert.equal(scored.playing, before.playing);

  assert.equal((await chat('name:!!!')).renamed, false, 'a name with no words is ignored');
  const same = await chat('name:the glass ghost ferry');
  assert.equal(same.renamed, false, 'the same name again is not a rename');
  assert.equal((await bed()).updatedAt, scored.updatedAt);
  assert.match(prompts.at(-1), /This conversation is called "The Glass Ghost Ferry"/);

  await post('/api/tools/whimsy', { action: 'chat_auto', chatAutoScore: false });
  const renamed = await chat('name:Tomato Court');
  assert.equal(renamed.brain.conversationTitle, 'Tomato Court');
  const kept = await bed();
  assert.equal(kept.phrase, 'The Glass Ghost Ferry', 'with scoring off the music keeps its phrase');
  assert.equal(kept.genre, scored.genre, 'and its style');

  const saved = await (await post('/api/chat/clear', { disposition: 'saved_for_training' })).json();
  assert.equal(saved.ok, true);
  const { exchanges } = await (await fetch(base + '/api/memory/exchanges')).json();
  assert.equal(exchanges[0].name, 'Tomato Court', 'the saved conversation keeps his latest name');
  assert.equal((await (await fetch(base + '/api/brain')).json()).brain.conversationTitle, null, 'a cleared chat starts unnamed');
});
