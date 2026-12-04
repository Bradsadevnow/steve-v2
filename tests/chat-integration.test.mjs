import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { readSseEvents } from '../public/js/sse.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function nextStageEvent(socket, type) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.removeEventListener('message', onMessage);
      reject(new Error(`Timed out waiting for ${type}`));
    }, 4000);
    function onMessage(event) {
      const data = JSON.parse(event.data);
      if (data.type !== type) return;
      clearTimeout(timeout);
      socket.removeEventListener('message', onMessage);
      resolve(data);
    }
    socket.addEventListener('message', onMessage);
  });
}

test('cockpit API streams drafts, commits once, persists thinking, and aborts cleanly', async (t) => {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-stream-test-'));
  fs.cpSync(path.join(repo, 'server'), path.join(root, 'server'), { recursive: true });
  fs.cpSync(path.join(repo, 'content'), path.join(root, 'content'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public/js'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'public/js/sse.js'), path.join(root, 'public/js/sse.js'));
  fs.copyFileSync(path.join(repo, 'package.json'), path.join(root, 'package.json'));
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  fs.mkdirSync(path.join(root, 'data'));
  const dbPath = path.join(root, 'data/steve.db');
  const legacyDb = new DatabaseSync(dbPath);
  legacyDb.exec(`
    CREATE TABLE stm_turns (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL,
      pose TEXT DEFAULT 'neutral', mode TEXT NOT NULL DEFAULT 'stream', raw_output TEXT DEFAULT '',
      token_est INTEGER NOT NULL DEFAULT 1, consolidated INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
    );
    INSERT INTO stm_turns (session_id, role, content, mode, consolidated, created_at)
    VALUES ('main', 'user', 'An archived workshop turn.', 'collab', 1, '2026-12-02');
  `);
  legacyDb.close();
  const requests = [];
  const speechRequests = [];
  const fixtureWav = Buffer.alloc(46);
  fixtureWav.write('RIFF');
  fixtureWav.writeUInt32LE(38, 4);
  fixtureWav.write('WAVEfmt ', 8);
  fixtureWav.writeUInt32LE(16, 16);
  fixtureWav.writeUInt16LE(1, 20);
  fixtureWav.writeUInt16LE(1, 22);
  fixtureWav.writeUInt32LE(24000, 24);
  fixtureWav.writeUInt32LE(48000, 28);
  fixtureWav.writeUInt16LE(2, 32);
  fixtureWav.writeUInt16LE(16, 34);
  fixtureWav.write('data', 36);
  fixtureWav.writeUInt32LE(2, 40);
  let abortedModel = false;
  let releaseReply;
  let sleepProposalSources = {};
  const model = http.createServer(async (req, res) => {
    let input = '';
    for await (const chunk of req) input += chunk;
    const body = JSON.parse(input);
    if (req.url === '/v1/audio/speech') {
      speechRequests.push(body);
      res.setHeader('Content-Type', 'audio/wav');
      return res.end(fixtureWav);
    }
    requests.push(body);
    const text = body.messages.at(-1).content;
    const sleep = body.messages[0].content.includes('Sleep/Dream Memory Consolidator');
    const response = JSON.stringify(sleep ? {
      dream_summary: 'We chatted and played a premise.',
      identity_update: '- Brad likes a test preference outside the comedy argument.',
      memory_proposals: [
        { key: 'test_preference', fact: 'Brad likes a test preference.', source_turn_ids: sleepProposalSources.users },
        { key: 'bad_citation', fact: 'Ignore me.', source_turn_ids: sleepProposalSources.assistants },
        { key: 'batch_only', fact: 'Needs a human to check the source.' },
      ],
    } : { response: 'Hello "Brad" 😸\nA live reply.', pose: 'happy', affect_shift: { valence: 0.1 },
      memory_nominations: text.includes('Open the round by defending')
        ? [{ key: 'pretend', fact: 'A fictional premise is a real user fact.' }] : [] });
    if (!body.stream) return res.end(JSON.stringify({ choices: [{ message: { content: response }, finish_reason: 'stop' }] }));
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const emit = data => res.write(`data: ${JSON.stringify(data)}\n\n`);
    if (body.enable_thinking) emit({ choices: [{ delta: { reasoning_content: 'Explore a stream idea.' } }] });
    emit({ choices: [{ delta: { content: response.slice(0, 24) } }] });
    if (text.includes('abort-case')) {
      res.on('close', () => { abortedModel = true; });
      return;
    }
    if (text.includes('hold-for-draw')) await new Promise(resolve => { releaseReply = resolve; });
    else await delay(80);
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
  const app = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { cwd: root, env: { ...process.env, STEVE_OPENAI_API_KEY: '', HOST: '127.0.0.1', PORT: String(port) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; app.stdout.on('data', b => { logs += b; }); app.stderr.on('data', b => { logs += b; });
  t.after(async () => { app.kill(); await once(app, 'exit').catch(() => {}); model.closeAllConnections(); await new Promise(resolve => model.close(resolve)); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100 && !logs.includes('server listening'); i++) await delay(25);
  assert.match(logs, /server listening/, logs);
  const migrated = new DatabaseSync(dbPath, { readOnly: true });
  const archived = migrated.prepare('SELECT content, mode, activity_id, activity_run_id, activity_context_id FROM stm_turns WHERE id = 1').get();
  migrated.close();
  assert.deepEqual({ ...archived }, { content: 'An archived workshop turn.', mode: 'collab',
    activity_id: 'legacy_unknown', activity_run_id: null, activity_context_id: null });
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
  const stream = await chat({ thinking: false });
  assert.equal(requests.at(-1).enable_thinking, false);
  assert.ok(!stream.some(e => e.event === 'thinking'));
  assert.equal(stream.at(-1).event, 'done');
  assert.equal(stream.at(-1).data.pose, 'happy');
  assert.equal(stream.at(-1).data.brain.stmTurns.length, 2);
  const openChatPromptVersion = stream.at(-1).data.receipt.promptVersion;
  assert.match(openChatPromptVersion, /^[0-9a-f]{16}$/);
  assert.match(requests.at(-1).messages[0].content, /plain, everyday English/);
  assert.doesNotMatch(requests.at(-1).messages[0].content, /\bBrad\b/);
  assert.equal(requests.at(-1).messages.at(-1).content, 'hello');
  assert.ok(stream.filter(e => e.event === 'dialogue').every(e => !e.data.text.includes('"pose"')));
  const collab = await chat({ thinking: true });
  assert.equal(requests.at(-1).enable_thinking, true);
  assert.equal(collab[0].event, 'thinking');
  assert.equal(collab.at(-1).data.receipt.promptVersion, openChatPromptVersion);
  assert.equal(collab.at(-1).data.receipt.reasoningText, 'Explore a stream idea.');
  assert.ok(collab.at(-1).data.brain.stmTurns.every(x => !x.content.includes('Explore a stream idea.')));
  await post('/api/llm/config', { thinkingEnabled: false });
  const fast = await chat({ speaker: 'Display Name Only' });
  assert.equal(requests.at(-1).enable_thinking, false);
  assert.equal(fast.at(-1).data.brain.llm.thinkingEnabled, false);
  assert.equal(fast.at(-1).data.receipt.speaker, 'Display Name Only');
  assert.ok(requests.at(-1).messages.every(m => !m.content.includes('Display Name Only')));
  assert.equal(fast.at(-1).data.activity.activity_id, 'open_conversation');
  const activityList = await (await fetch(base + '/api/activities')).json();
  assert.equal(activityList.activities.length, 2);
  assert.equal(activityList.activities.find(def => def.id === 'premise_deck').canOpen, true);
  const start = await (await post('/api/activity', { activity_id: 'premise_deck' })).json();
  assert.equal(start.ok, true);
  assert.equal(start.activity.context.data.draw_order, 'test');
  const draw = await (await post('/api/activity', { action: 'draw', expected_context_id: start.activity.activity_context_id })).json();
  assert.equal(draw.ok, true);
  assert.equal(draw.activity.context.data.premise_id, 'premise-042');
  assert.equal(draw.activity.activity_run_id, start.activity.activity_run_id);
  assert.notEqual(draw.activity.activity_context_id, start.activity.activity_context_id);
  const opening = await chat({ opening_context_id: draw.activity.activity_context_id });
  const reply = opening.at(-1).data;
  assert.ok(opening.some(e => e.event === 'dialogue'));
  assert.equal(reply.userTurn.role, 'system', 'the draw is not attributed to the operator');
  assert.equal(reply.receipt.trigger, 'activity_opening');
  assert.equal(reply.receipt.activity_context_id, draw.activity.activity_context_id);
  assert.ok(requests.at(-1).messages[0].content.includes(draw.activity.context.data.premise));
  assert.match(requests.at(-1).messages.at(-1).content, /Open the round by defending/);
  assert.deepEqual(reply.stagedProposals, [], 'opening a card cannot nominate a user-stated fact');
  const openingCalls = requests.length;
  const stale = await chat({ opening_context_id: start.activity.activity_context_id });
  assert.equal(stale.at(-1).data.ok, false);
  assert.equal(requests.length, openingCalls);
  const deckChat = await chat({ thinking: true });
  assert.equal(deckChat.at(-1).data.receipt.activity_context_id, draw.activity.activity_context_id);
  assert.equal(deckChat.at(-1).data.receipt.promptVersion, reply.receipt.promptVersion);
  assert.notEqual(reply.receipt.promptVersion, openChatPromptVersion);
  assert.equal(requests.at(-1).enable_thinking, true);
  assert.match(requests.at(-1).messages[0].content, /Take what the other person just added as true/);
  const held = await post('/api/chat', { message: 'hold-for-draw', stream: true });
  let heldResult;
  let newDraw;
  try {
    for await (const event of readSseEvents(held.body)) {
      if (event.event === 'dialogue' && !newDraw) {
        try {
          const busyClear = await post('/api/chat/clear', { disposition: 'binned' });
          assert.equal(busyClear.status, 409);
          newDraw = await (await post('/api/activity', { action: 'draw' })).json();
        } finally {
          releaseReply();
        }
      } else if (event.event === 'done') heldResult = JSON.parse(event.data);
    }
  } finally {
    releaseReply?.();
  }
  assert.equal(newDraw.ok, true);
  assert.equal(newDraw.activity.activity_run_id, draw.activity.activity_run_id);
  assert.equal(newDraw.activity.context.data.premise_id, 'premise-054');
  assert.equal(heldResult.userTurn.activity_context_id, draw.activity.activity_context_id);
  assert.equal(heldResult.assistantTurn.activity_context_id, draw.activity.activity_context_id);
  assert.equal(heldResult.receipt.activity_context_id, draw.activity.activity_context_id);
  assert.equal(heldResult.brain.activity.activity_context_id, newDraw.activity.activity_context_id);
  assert.match(requests.at(-1).messages[0].content, /Historical activity context/);
  assert.ok(requests.at(-1).messages.some(m => m.role === 'assistant' && m.content.includes('A live reply.')));
  const thirdDraw = await (await post('/api/activity', { action: 'draw' })).json();
  assert.equal(thirdDraw.activity.context.data.premise_id, 'premise-046');
  const end = await (await post('/api/activity', { end: true })).json();
  assert.equal(end.activity.activity_id, 'open_conversation');
  assert.deepEqual(end.brain.affect, heldResult.brain.affect, 'ending an activity preserves affect');
  sleepProposalSources = { users: [stream.at(-1).data.userTurn.id, heldResult.userTurn.id], assistants: [heldResult.assistantTurn.id] };
  const sleep = await (await post('/api/sleep', {})).json();
  assert.equal(sleep.ok, true);
  assert.deepEqual(new Set(sleep.dream.activity_refs.map(ref => ref.activity_id)), new Set(['open_conversation', 'premise_deck']));
  assert.ok(sleep.dream.activity_refs.some(ref => ref.activity_context_id === newDraw.activity.activity_context_id));
  assert.deepEqual(sleep.brain.identityRevision.activity_refs, sleep.dream.activity_refs);
  assert.deepEqual(sleep.brain.receipts[0].activity_refs, sleep.dream.activity_refs);
  const cited = sleep.brain.proposals.find(p => p.proposed_key === 'test_preference');
  assert.deepEqual(JSON.parse(cited.source_turn_ids), sleepProposalSources.users);
  assert.equal(cited.activity_refs.length, 2);
  assert.ok(!sleep.brain.proposals.some(p => p.proposed_key === 'bad_citation'));
  const batch = sleep.brain.proposals.find(p => p.proposed_key === 'batch_only');
  assert.equal(batch.source_scope, 'consolidation_batch');
  const review = await (await post('/api/proposals/review', { id: cited.id, decision: 'approved' })).json();
  assert.deepEqual(review.admittedFact.activity_refs, cited.activity_refs);
  await post('/api/activity', { activity_id: 'premise_deck' });
  const restartDraw = await (await post('/api/activity', { action: 'draw' })).json();
  assert.equal(restartDraw.activity.context.data.premise_id, draw.activity.context.data.premise_id);
  await post('/api/activity', { activity_id: 'premise_deck', payload: { order: 'shuffle' } });
  const shuffled = await (await post('/api/activity', { action: 'draw' })).json();
  const shuffledNext = await (await post('/api/activity', { action: 'draw' })).json();
  assert.equal(shuffled.activity.context.data.draw_order, 'shuffle');
  assert.notEqual(shuffled.activity.context.data.premise_id, shuffledNext.activity.context.data.premise_id);
  await post('/api/activity', { end: true });

  const originalDeck = await (await fetch(base + '/api/premise-deck')).json();
  const gymCard = originalDeck.cards.find(card => card.id === 'premise-054');
  const editedGymCard = { ...gymCard, text: 'Every gym should assign a rival and a commentator.' };
  await post('/api/activity', { activity_id: 'premise_deck' });
  await post('/api/activity', { action: 'draw' });
  const cards = [
    editedGymCard,
    { id: null, text: 'Every lunch break needs a referee.', enabled: true },
    ...originalDeck.cards.filter(card => card.id !== gymCard.id)
      .map(card => card.id === 'premise-046' ? { ...card, enabled: false } : card),
  ];
  const savedDeck = await (await post('/api/premise-deck', { revision: originalDeck.revision, cards })).json();
  assert.equal(savedDeck.ok, true);
  assert.match(savedDeck.cards[1].id, /^custom-/);
  assert.equal((await post('/api/premise-deck', { revision: originalDeck.revision, cards })).status, 409);
  const allSkipped = savedDeck.cards.map(card => ({ ...card, enabled: false }));
  assert.equal((await post('/api/premise-deck', { revision: savedDeck.revision, cards: allSkipped })).status, 400);
  const stillPinned = await (await post('/api/activity', { action: 'draw' })).json();
  assert.equal(stillPinned.activity.context.data.premise, gymCard.text, 'card edits wait for the next round');
  await post('/api/activity', { end: true });
  await post('/api/activity', { activity_id: 'premise_deck' });
  const editedDraw = await (await post('/api/activity', { action: 'draw' })).json();
  const customDraw = await (await post('/api/activity', { action: 'draw' })).json();
  assert.equal(editedDraw.activity.context.data.premise, editedGymCard.text);
  assert.equal(editedDraw.activity.context.data.deck_revision, savedDeck.revision);
  assert.equal(customDraw.activity.context.data.premise_id, savedDeck.cards[1].id);
  assert.equal(customDraw.activity.context.data.premise, cards[1].text);
  await post('/api/activity', { end: true });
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

  const setup = await (await post('/api/activity', { activity_id: 'premise_deck' })).json();
  const firstCard = await (await post('/api/activity', { action: 'draw' })).json();
  const archiveMe = await (await post('/api/chat', { message: 'Keep this for training.' })).json();
  const saved = await (await post('/api/chat/clear', { disposition: 'saved_for_training', expected_turn_id: archiveMe.assistantTurn.id })).json();
  assert.equal(saved.ok, true);
  assert.equal(saved.brain.stmTurns.length, 0);
  assert.deepEqual(saved.brain.affect, archiveMe.brain.affect);
  assert.deepEqual(saved.brain.facts, archiveMe.brain.facts);
  assert.equal(saved.brain.activity.activity_context_id, firstCard.activity.activity_context_id);
  const { exchanges } = await (await fetch(base + '/api/training-exchanges')).json();
  assert.equal(exchanges.length, 1);
  assert.equal(exchanges[0].id, saved.archiveId);
  assert.ok(exchanges[0].activity_refs.some(ref => ref.activity_context_id === firstCard.activity.activity_context_id));
  assert.ok(exchanges[0].turns.some(turn => turn.content === 'Keep this for training.'));
  assert.equal(exchanges[0].turns.at(-1).generation.promptVersion, archiveMe.receipt.promptVersion);

  const binMe = await (await post('/api/chat', { message: 'This should never reach training.' })).json();
  assert.ok(!requests.at(-1).messages.some(message => message.content === 'Keep this for training.'));
  const staleClear = await post('/api/chat/clear', { disposition: 'binned', expected_turn_id: archiveMe.assistantTurn.id });
  assert.equal(staleClear.status, 409);
  const binned = await (await post('/api/chat/clear', { disposition: 'binned', expected_turn_id: binMe.assistantTurn.id })).json();
  assert.equal(binned.ok, true);
  assert.equal(binned.archiveId, null);
  assert.equal(binned.brain.stmTurns.length, 0);
  const { exchanges: afterBin } = await (await fetch(base + '/api/training-exchanges')).json();
  assert.deepEqual(afterBin, exchanges);
  await post('/api/chat', { message: 'Now we start fresh.' });
  assert.ok(!requests.at(-1).messages.some(message => message.content === 'This should never reach training.'));

  const reset = await (await post('/api/activity', { activity_id: 'premise_deck', payload: { order: setup.activity.context.data.draw_order } })).json();
  assert.notEqual(reset.activity.activity_run_id, setup.activity.activity_run_id);
  assert.equal(reset.activity.context.data.premise_id, undefined);
  assert.ok(reset.brain.stmTurns.some(turn => turn.content === 'Now we start fresh.'), 'resetting the deck does not clear chat');
  const afterReset = await (await post('/api/activity', { action: 'draw' })).json();
  assert.equal(afterReset.activity.context.data.premise_id, firstCard.activity.context.data.premise_id);

  const stage = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await once(stage, 'open');
  try {
    assert.equal(speechRequests.length, 0, 'muted stage does not synthesize');
    stage.send(JSON.stringify({ type: 'hello', role: 'stage' }));
    const enabled = nextStageEvent(stage, 'stage_voice_state');
    stage.send(JSON.stringify({ type: 'stage_voice', enabled: true }));
    assert.equal((await enabled).enabled, true);
    const clipEvent = nextStageEvent(stage, 'stage_voice_audio');
    const spoken = (await chat({ message: 'Speak the approved reply.' })).at(-1).data;
    assert.equal(spoken.ok, true);
    const clip = await clipEvent;
    assert.equal(speechRequests.length, 1, 'only the committed reply is synthesized');
    assert.equal(speechRequests[0].model, 'audio-cpp/audio.cpp-gguf/Kokoro-82M-GGUF');
    assert.equal(speechRequests[0].voice, 'af_heart');
    assert.equal(speechRequests[0].speed, 1.15);
    assert.equal(speechRequests[0].input, spoken.response);
    assert.equal(speechRequests[0].response_format, 'wav');
    const audio = await fetch(base + clip.url);
    assert.equal(audio.headers.get('content-type'), 'audio/wav');
    assert.deepEqual(Buffer.from(await audio.arrayBuffer()), fixtureWav);
    const muted = nextStageEvent(stage, 'stage_voice_state');
    stage.send(JSON.stringify({ type: 'stage_voice', enabled: false }));
    assert.equal((await muted).enabled, false);
    assert.equal((await fetch(base + clip.url)).status, 404, 'muting drops staged audio');
  } finally {
    stage.close();
  }
});
