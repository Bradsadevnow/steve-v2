import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';

function makeTempWorkspace() {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-guards-test-'));
  fs.cpSync(path.join(repo, 'server'), path.join(root, 'server'), { recursive: true });
  fs.cpSync(path.join(repo, 'content/starters'), path.join(root, 'content/starters'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public/js'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'public/js/sse.js'), path.join(root, 'public/js/sse.js'));
  fs.copyFileSync(path.join(repo, 'package.json'), path.join(root, 'package.json'));
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  return root;
}

test('preserves valid JSON envelopes with inner code fences and rejects raw JSON leaks', async (t) => {
  const root = makeTempWorkspace();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const { extractJsonProposal, stripModelWrapper } = await import(
    pathToFileURL(path.join(root, 'server/llm.mjs')).href
  );

  const raw = JSON.stringify({
    response: 'Try this:\n```js\nconst ok = true;\n```\nLooks clean.',
    pose: 'thinking',
    affect_shift: { valence: 0.1 },
    memory_nominations: [],
  });

  const direct = extractJsonProposal(raw);
  assert.equal(direct.ok, true);
  assert.equal(direct.extractedBy, 'direct_raw');
  assert.equal(direct.parsed.pose, 'thinking');
  assert.match(direct.parsed.response, /const ok = true;/);

  const outerWrapped = '```json\n' + raw + '\n```';
  assert.equal(stripModelWrapper(outerWrapped), raw);
  const unwrapped = extractJsonProposal(outerWrapped);
  assert.equal(unwrapped.ok, true);
  assert.equal(unwrapped.parsed.pose, 'thinking');
  assert.match(unwrapped.parsed.response, /```js/);

  const midString = '{"response":"Halfway through say\\';
  const salvaged = extractJsonProposal(midString);
  assert.equal(salvaged.ok, true);
  assert.equal(salvaged.extractedBy, 'truncated_salvage');
  assert.equal(salvaged.parsed.response, 'Halfway through say');

  const unusable = '{"pose":"happy","affect_shift":{"valence":';
  const rejected = extractJsonProposal(unusable);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.malformedEnvelope, true);
  assert.equal(rejected.fallbackText, '');

  const plainProse = 'Just regular plain text without JSON.';
  const prose = extractJsonProposal(plainProse);
  assert.equal(prose.ok, false);
  assert.equal(prose.malformedEnvelope, false);
  assert.equal(prose.fallbackText, plainProse);
});

test('governance gate blocks non-string response, malformed envelope leak, and NaN affect poisoning', async (t) => {
  const previousKey = process.env.STEVE_OPENAI_API_KEY;
  delete process.env.STEVE_OPENAI_API_KEY;
  t.after(() => {
    if (previousKey !== undefined) process.env.STEVE_OPENAI_API_KEY = previousKey;
  });
  const root = makeTempWorkspace();
  let nextPayload = '';

  const mockModel = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: nextPayload }, finish_reason: 'stop' }],
      }),
    );
  });

  await new Promise((resolve) => mockModel.listen(0, '127.0.0.1', resolve));
  const { port } = mockModel.address();

  const memory = await import(pathToFileURL(path.join(root, 'server/memory.mjs')).href);
  const affect = await import(pathToFileURL(path.join(root, 'server/affect.mjs')).href);
  const { runGovernedTurn } = await import(pathToFileURL(path.join(root, 'server/turn.mjs')).href);

  t.after(() => {
    mockModel.close();
    try {
      memory.getDb().close();
    } catch {
      // Ignore if already closed
    }
    fs.rmSync(root, { recursive: true, force: true });
  });

  memory.initMemoryStore();
  memory.saveLlmConfig({ baseUrl: `http://127.0.0.1:${port}/v1`, model: 'mock-gemma' });
  affect.initAffect();

  // Case A: non-string response + NaN-inducing affect delta
  nextPayload = JSON.stringify({
    response: { nested: 'object' },
    pose: 'happy',
    affect_shift: { irritation: 'oops', valence: 0.1 },
  });
  const resA = await runGovernedTurn({ message: 'test object response' });
  assert.equal(resA.gateDecision, 'FALLBACK');
  assert.equal(resA.response.includes('[object Object]'), false);
  assert.equal(resA.pose, 'confused');
  assert.equal(Number.isFinite(resA.affect.irritation), true);
  assert.equal(Number.isFinite(resA.affect.valence), true);

  // Case B: unsalvageable malformed JSON envelope must not publish JSON syntax
  nextPayload = '{"pose":"excited","affect_shift":';
  const resB = await runGovernedTurn({ message: 'test malformed envelope' });
  assert.equal(resB.gateDecision, 'FALLBACK');
  assert.equal(resB.response.startsWith('{'), false);
  assert.equal(resB.pose, 'confused');

  // Case C: subsequent valid turn still has finite affect
  nextPayload = JSON.stringify({
    response: 'Clean follow-up.',
    pose: 'speaking',
    affect_shift: { valence: 0.05, irritation: -0.05 },
  });
  const resC = await runGovernedTurn({ message: 'normal follow-up' });
  assert.equal(resC.gateDecision, 'ACCEPT');
  assert.equal(resC.pose, 'speaking');
  assert.equal(Number.isFinite(resC.affect.irritation), true);
});

test('OpenAI streams live proposals through the gate while Sleep uses the local model', async (t) => {
  const root = makeTempWorkspace();
  const modulePath = name => pathToFileURL(path.join(root, 'server', `${name}.mjs`)).href;
  const memory = await import(modulePath('memory'));
  const { initAffect } = await import(modulePath('affect'));
  const { runGovernedTurn } = await import(modulePath('turn'));
  const { runSleepCycle } = await import(modulePath('sleep'));
  const previousKey = process.env.STEVE_OPENAI_API_KEY;
  process.env.STEVE_OPENAI_API_KEY = 'fixture-cloud-key';
  t.after(() => {
    if (previousKey === undefined) delete process.env.STEVE_OPENAI_API_KEY;
    else process.env.STEVE_OPENAI_API_KEY = previousKey;
    memory.getDb().close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  memory.initMemoryStore();
  initAffect();
  memory.saveLlmConfig({ baseUrl: 'http://127.0.0.1:8888/v1', model: 'fixture-gemma', apiKey: 'fixture-local-key' });
  const cloud = 'https://api.openai.com/v1/chat/completions';
  const local = 'http://127.0.0.1:8888/v1/chat/completions';
  const modelReply = { response: 'A tomato is just a salad with a PR team.', pose: 'happy' };
  const fixtureUsage = { prompt_tokens: 1000, completion_tokens: 45 };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, body, authorization: options.headers.Authorization });
    if (url === local) {
      const consolidation = JSON.stringify({ dream_summary: 'A mock tomato debate.', memory_proposals: [] });
      return Response.json({ choices: [{ message: { content: consolidation }, finish_reason: 'stop' }] });
    }
    assert.equal(url, cloud);
    const content = JSON.stringify(modelReply);
    if (!body.stream) return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
    const events = [
      { choices: [{ delta: { content: content.slice(0, 25) } }] },
      { choices: [{ delta: { content: content.slice(25) }, finish_reason: 'stop' }] },
      { choices: [], usage: fixtureUsage },
    ];
    const stream = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
  });

  const progress = [];
  const turn = await runGovernedTurn({ message: 'Defend tomatoes.', thinking: true, onProgress: event => progress.push(event) });
  assert.equal(turn.ok, true);
  assert.equal(turn.receipt.provider, 'OpenAI');
  assert.equal(turn.receipt.model, 'gpt-5.6-terra');
  assert.deepEqual(turn.receipt.usage, fixtureUsage);
  assert.equal(turn.pose, modelReply.pose);
  assert.equal(turn.response, modelReply.response);
  assert.equal(progress.at(-1).text, modelReply.response);
  assert.ok(progress.every(event => event.type !== 'thinking'));
  assert.equal(requests[0].authorization, 'Bearer fixture-cloud-key');
  assert.equal(requests[0].body.reasoning_effort, 'low');
  assert.deepEqual(requests[0].body.response_format, { type: 'json_object' });
  assert.equal(requests[0].body.enable_thinking, undefined);
  assert.equal(requests[0].body.temperature, undefined);
  assert.equal(requests[0].body.max_completion_tokens, 2400);

  const quick = await runGovernedTurn({ message: 'One more.', thinking: false });
  assert.equal(quick.ok, true);
  assert.equal(requests[1].body.reasoning_effort, 'none');
  assert.equal(requests[1].body.stream, false);

  const sleep = await runSleepCycle();
  assert.equal(sleep.ok, true);
  assert.equal(requests[2].url, local);
  assert.equal(requests[2].authorization, 'Bearer fixture-local-key');
  assert.equal(requests[2].body.model, 'fixture-gemma');
  assert.match(requests[2].body.messages[1].content, /Defend tomatoes\./);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'data/llm_config.json'), 'utf8'), /fixture-cloud-key/);
});

test('shared history keeps full legacy conversations together', async (t) => {
  const root = makeTempWorkspace();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const { buildConversationHistory } = await import(pathToFileURL(path.join(root, 'server/turn.mjs')).href);

  const turns = [
    { role: 'user', mode: 'collab', content: 'Long architecture note about lighting' },
    { role: 'assistant', mode: 'collab', pose: 'thinking', content: 'Multi-paragraph brainstorm response' },
    { role: 'user', mode: 'stream', content: 'Chat asks why you have cat ears' },
  ];

  const messages = buildConversationHistory(turns);
  assert.equal(messages.length, 3);
  assert.equal(messages[2].content, 'Chat asks why you have cat ears');
  assert.equal(messages[1].content, 'Multi-paragraph brainstorm response');
  assert.equal(messages[1].role, 'assistant');
});
