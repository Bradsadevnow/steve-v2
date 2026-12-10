import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function makeTempWorkspace() {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-dream-show-test-'));
  fs.cpSync(path.join(repo, 'server'), path.join(root, 'server'), { recursive: true });
  fs.cpSync(path.join(repo, 'content/starters'), path.join(root, 'content/starters'), { recursive: true });
  fs.cpSync(path.join(repo, 'content/debate'), path.join(root, 'content/debate'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public/js'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'public/js/sse.js'), path.join(root, 'public/js/sse.js'));
  fs.copyFileSync(path.join(repo, 'package.json'), path.join(root, 'package.json'));
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  return root;
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const PNG = Buffer.from('fake-png-bytes');
const isImage = url => String(url).includes('/images/generations');
const picture = () => Response.json({ data: [{ b64_json: PNG.toString('base64') }] });
const RATE = 48000;

/** Each phrase becomes 100 samples per word, in two chunks. */
function fakeEngine() {
  const calls = [];
  return {
    state: 'ready', calls,
    async *speak(text, { style }) {
      calls.push({ text, style });
      const words = text.replace(/\[[a-z ]+\]/g, '').trim().split(/\s+/).length;
      const half = Buffer.alloc(words * 100);
      yield half;
      yield Buffer.alloc(words * 100);
    },
  };
}

const scene = (n, extra = {}) => ({
  image: `A glowing jellyfish lantern drifting over a sleepy town, scene ${n}.`,
  lines: `Okay so scene ${n} starts here. Then it gets weird, right? And it ends.`,
  reaction: 'joy', intensity: 3,
  cues: [
    { id: 'eyes_glance_left', sentence: 1 },
    { id: 'brow_raise', sentence: 1, timing: 'together' },
    { id: 'head_shake', sentence: 2 },
  ],
  ...extra,
});

async function setup(t) {
  const root = makeTempWorkspace();
  const load = name => import(pathToFileURL(path.join(root, 'server', `${name}.mjs`)).href);
  const memory = await load('memory');
  memory.initMemoryStore();
  const shows = await load('dream-show');
  const previousKey = process.env.STEVE_OPENAI_API_KEY;
  process.env.STEVE_OPENAI_API_KEY = 'fixture-cloud-key';
  t.after(() => {
    if (previousKey === undefined) delete process.env.STEVE_OPENAI_API_KEY;
    else process.env.STEVE_OPENAI_API_KEY = previousKey;
    memory.getDb().close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, memory, shows };
}

test('a show script keeps four scenes and governs every scene’s feeling and actions like a chat turn', async (t) => {
  const { shows } = await setup(t);
  const script = shows.validateScript({ palette: 'moonlit lilac', scenes: [
    scene(1, { cues: [{ id: 'eyes_glance_left', sentence: 9 }, { id: 'not_a_cue', sentence: 1 }] }),
    scene(2, { reaction: 'furious', intensity: 12, lines: 'Hi [laughing] there. [sigh] [dance] Again.' }),
    scene(3), scene(4),
  ] });
  assert.equal(script.scenes.length, 4);
  const [first, second, third] = script.scenes;
  assert.deepEqual(first.cues.map(cue => [cue.id, cue.sentence]), [['eyes_glance_left', 3]], 'a sentence past the end lands on the last');
  assert.deepEqual(first.rejectedCues, ['Unknown cue ID.'], 'unknown gestures are dropped and kept for review');
  assert.equal(second.reaction, 'neutral');
  assert.equal(second.intensity, 5);
  assert.equal(second.lines, 'Hi [laughing] there. Again.', 'one known speech tag per scene; unknown ones are never read aloud');
  assert.equal(third.cues[1].timing, 'together');
  assert.equal(third.imageStatus, 'pending');
  assert.throws(() => shows.validateScript({ scenes: [scene(1), scene(2), scene(3)] }), /exactly 4 scenes/);
  assert.throws(() => shows.validateScript({ scenes: [scene(1), scene(2), scene(3), scene(4, { lines: '[sigh]' })] }), /without lines/);
});

test('recording a scene phrase by phrase gives each sentence its real start', async (t) => {
  const { shows } = await setup(t);
  const engine = fakeEngine();
  const lines = 'Okay so I was on a boat made entirely of pudding and the captain, who was a very serious goose, kept saluting me. Wild. The end.';
  const take = await shows.recordScene({ lines, reaction: 'joy', intensity: 3 }, engine);
  assert.ok(engine.calls.length >= 3);
  assert.ok(engine.calls.every(call => call.style === 'happy and warm, bright'));
  assert.equal(take.pcm.length, take.phrases.at(-1).end * 2);
  // The long first sentence is cut at its comma, so sentence 2 starts after two phrases.
  const firstSentence = take.phrases.filter(phrase => phrase.sentence === 1);
  assert.equal(firstSentence.length, 2);
  assert.deepEqual(take.sentenceStartsMs, [1, 2, 3].map(n => Math.round(take.phrases.find(p => p.sentence === n).start / RATE * 1000)));
  assert.equal(take.voiceMs, Math.round(take.phrases.at(-1).end / RATE * 1000));
});

test('a consolidation dream gets a show made in the background: script, then voice', async (t) => {
  const { memory, shows } = await setup(t);
  let request;
  const imageRequests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (isImage(url)) {
      imageRequests.push(JSON.parse(options.body));
      return picture();
    }
    request = JSON.parse(options.body);
    assert.ok(request.messages.some(message => /json/i.test(message.content)));
    const content = JSON.stringify({ palette: 'candy pink starlight', scenes: [scene(1), scene(2), scene(3), scene(4)] });
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
  });
  const dream = memory.recordDream({ title: 'The Pudding Boat', summary: 'I sailed a pudding boat.', motifs: ['pudding'], consolidationRunId: 1 });
  const engine = fakeEngine();
  shows.setShowVoiceEngine(engine);
  assert.equal(shows.queueShowForDream(dream.id), true);
  assert.equal(shows.getShowConsole().making.dreamId, dream.id);
  assert.throws(() => shows.startShow(dream.id), /still making a show/);
  for (let i = 0; i < 80 && shows.getShowConsole().making; i++) await tick();

  const { shows: [show], making } = shows.getShowConsole();
  assert.equal(making, null);
  assert.equal(show.status, 'ready');
  assert.equal(show.trigger, 'consolidation');
  assert.match(request.messages[0].content, /eyes_glance_left/, 'the script prompt carries his real gesture catalog');
  assert.match(request.messages[1].content, /pudding boat/);
  assert.equal(show.scenes.length, 4);
  assert.equal(imageRequests.length, 8, 'both shots are painted for every scene');
  assert.ok(imageRequests.every(body => body.model === shows.DREAM_IMAGE_MODEL && body.size === '1536x1024'));
  assert.ok(imageRequests.every(body => body.prompt.startsWith(shows.HOUSE_STYLE) && body.prompt.includes('candy pink starlight')));
  for (const item of show.scenes) {
    const shots = imageRequests.filter(body => body.prompt.includes(`scene ${item.n}.`));
    assert.equal(shots.length, 2);
    assert.match(shots[0].prompt, /wide establishing shot/);
    assert.match(shots[1].prompt, /close-up/);
    assert.equal(item.imageStatus, 'ready');
    assert.equal(item.detailShot.imageStatus, 'ready');
    assert.deepEqual(fs.readFileSync(shows.scenePicturePath(show.id, item.n)), PNG);
    assert.deepEqual(fs.readFileSync(shows.scenePicturePath(show.id, item.n, 'detail')), PNG);
    assert.equal(item.hasVoice, true);
    assert.equal(item.sentenceStartsMs.length, 3);
    const wav = fs.readFileSync(shows.sceneAudioPath(show.id, item.n));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.length - 44, item.phrases.at(-1).end * 2);
  }

  shows.deleteShow(show.id);
  assert.equal(shows.getShowConsole().shows.length, 0);
  assert.equal(fs.existsSync(path.dirname(shows.sceneAudioPath(show.id, 1))), false);
  assert.ok(memory.getDb().prepare('SELECT 1 FROM dreams WHERE id = ?').get(dream.id), 'deleting a show keeps its dream');
});

test('a show paints anchors for the world pieces it uses first, then paints its scenes with them', async (t) => {
  const { root, memory, shows } = await setup(t);
  const imagination = await import(pathToFileURL(path.join(root, 'server', 'imagination.mjs')).href);
  const db = memory.getDb();
  imagination.ensureImaginationTables(db);
  const now = new Date().toISOString();
  const add = (name, type) => Number(db.prepare('INSERT INTO imagination_nodes (name, type, details, created_at) VALUES (?, ?, ?, ?)')
    .run(name, type, `${name} details`, now).lastInsertRowid);
  const lantern = add('Jellyfish Lantern', 'artifact');   // named in every scene picture
  const captain = add('Pudding Captain', 'character');    // touched by the dream, never named
  const stranger = add('Faraway Mall', 'place');          // nothing to do with this dream
  const dream = memory.recordDream({ title: 'The Pudding Boat', summary: 'I sailed a pudding boat.', motifs: ['pudding'], consolidationRunId: 1 });
  db.prepare('INSERT INTO imagination_dream_nodes (dream_id, node_id, created_at) VALUES (?, ?, ?)').run(dream.id, captain, now);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).includes('/images/')) {
      calls.push({ url: String(url), refs: options.body instanceof FormData ? options.body.getAll('image[]').length : 0 });
      return picture();
    }
    const content = JSON.stringify({ palette: 'candy pink starlight', scenes: [scene(1), scene(2), scene(3), scene(4)] });
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
  });
  shows.setShowVoiceEngine(fakeEngine());
  shows.queueShowForDream(dream.id);
  for (let i = 0; i < 120 && shows.getShowConsole().making; i++) await tick();
  const [show] = shows.getShowConsole().shows;
  assert.equal(show.status, 'ready');
  const anchorPath = id => imagination.anchorImagePath(id);
  assert.ok(fs.existsSync(anchorPath(lantern)) && fs.existsSync(anchorPath(captain)), 'the pieces the show uses get anchors');
  assert.equal(fs.existsSync(anchorPath(stranger)), false, 'pieces the show never uses stay unpainted');
  assert.deepEqual(calls.slice(0, 2).map(call => call.url.endsWith('/generations')), [true, true], 'anchors are painted first');
  const scenesCalls = calls.slice(2);
  assert.equal(scenesCalls.length, 8);
  assert.ok(scenesCalls.every(call => call.url.endsWith('/edits') && call.refs === 2), 'every scene is painted with both new anchors');
  assert.deepEqual(shows.missingShowAnchors(dream.id, show), [], 'a later show reuses them instead of painting again');
  fs.rmSync(anchorPath(lantern));
  fs.rmSync(anchorPath(captain));
  assert.deepEqual(shows.missingShowAnchors(dream.id, show, { max: 1 }).map(piece => piece.name), ['Jellyfish Lantern'],
    'named pieces come first, and a show paints at most its cap');
});

test('without a ready voice engine a show waits for its voice, and redo actions keeps the lines and voice', async (t) => {
  const { memory, shows } = await setup(t);
  let actionsReply = null;
  t.mock.method(globalThis, 'fetch', async url => {
    if (isImage(url)) return picture();
    const content = JSON.stringify(actionsReply ?? { palette: 'mint', scenes: [scene(1), scene(2), scene(3), scene(4)] });
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
  });
  const dream = memory.recordDream({ title: 'Mint', summary: 'A mint dream.' });
  shows.setShowVoiceEngine({ state: 'off' });
  await shows.startShow(dream.id).done;
  let [show] = shows.getShowConsole().shows;
  assert.equal(show.status, 'needs_voice');
  assert.throws(() => shows.startVoice(show.id), /isn’t ready/);

  shows.setShowVoiceEngine(fakeEngine());
  await shows.startVoice(show.id).done;
  actionsReply = { reaction: 'anxiety', intensity: 2, cues: [{ id: 'head_shake', sentence: 3 }] };
  const updated = await shows.redoActions(show.id, 2);
  [show] = shows.getShowConsole().shows;
  assert.equal(show.status, 'ready');
  assert.deepEqual(updated.scenes[1].cues.map(cue => [cue.id, cue.sentence]), [['head_shake', 3]]);
  assert.equal(updated.scenes[1].reaction, 'joy', 'the voice was recorded joyful, so the face stays joyful');
  assert.equal(updated.scenes[1].lines, scene(2).lines);
  assert.ok(updated.scenes[1].voiceMs > 0);
});

test('a voiced show is cast once: GPT says which world pieces each sentence brings up, and the stage gets them', async (t) => {
  const { root, memory, shows } = await setup(t);
  const imagination = await import(pathToFileURL(path.join(root, 'server', 'imagination.mjs')).href);
  const db = memory.getDb();
  imagination.ensureImaginationTables(db);
  const now = new Date().toISOString();
  const add = (name, type) => Number(db.prepare('INSERT INTO imagination_nodes (name, type, details, created_at) VALUES (?, ?, ?, ?)')
    .run(name, type, `${name} details`, now).lastInsertRowid);
  const sword = add('Blade of Fiscal Responsibility', 'artifact');
  const elsewhere = add('Faraway Mall', 'place');
  const dream = memory.recordDream({ title: 'Surcharge', summary: 'A fee for everything.' });
  db.prepare('INSERT INTO imagination_dream_nodes (dream_id, node_id, created_at) VALUES (?, ?, ?)').run(dream.id, sword, now);
  // The sword has a painted anchor; the mall has neither an anchor nor a link to this dream.
  fs.mkdirSync(path.join(root, 'data', 'imagination', 'anchors'), { recursive: true });
  fs.writeFileSync(imagination.anchorImagePath(sword, path.join(root, 'data')), PNG);
  const casts = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (isImage(url)) return picture();
    const body = JSON.parse(options.body);
    const asked = JSON.parse(body.messages.at(-1).content);
    if (asked.pieces) {
      casts.push(asked);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ scenes: [
        { n: 2, sentences: [{ sentence: 2, ids: [sword, elsewhere, 999] }] },
      ] }) }, finish_reason: 'stop' }] });
    }
    return Response.json({ choices: [{ message: { content: JSON.stringify({ palette: 'gold', scenes: [scene(1), scene(2), scene(3), scene(4)] }) }, finish_reason: 'stop' }] });
  });
  shows.setShowVoiceEngine(fakeEngine());
  await shows.startShow(dream.id).done;
  const [made] = shows.getShowConsole().shows;
  assert.equal(made.status, 'ready');
  assert.equal(casts.length, 1, 'casting is one chat call, made once the voice numbers the sentences');
  assert.deepEqual(casts[0].pieces.map(piece => [piece.name, Boolean(piece.about)]), [['Blade of Fiscal Responsibility', true]]);
  assert.deepEqual(casts[0].scenes[0].sentences.map(item => item.sentence), [1, 2, 3]);
  const show = shows.getShow(made.id);
  assert.deepEqual(show.scenes.map(item => item.cast), [[], [{ sentence: 2, ids: [sword] }], [], []], 'only pieces it was offered are kept');
  const beats = shows.sceneMentions(show.scenes[1], { db, dreamId: dream.id, painted: id => id === sword });
  assert.deepEqual(beats.map(beat => [beat.sentence, beat.pieces.map(piece => piece.name)]), [[2, ['Blade of Fiscal Responsibility']]]);
  assert.equal(await shows.castShow(made.id), true, 'casting again is allowed by hand');
});

test('the player streams each scene as its own voice turn, acts it out, and moves on when the stage has played it', async (t) => {
  const { memory, shows } = await setup(t);
  t.mock.method(globalThis, 'fetch', async url => isImage(url) ? picture() : Response.json({ choices: [{ message: {
    content: JSON.stringify({ palette: 'gold', scenes: [scene(1), scene(2), scene(3, { cues: [] }), scene(4)] }) }, finish_reason: 'stop' }] }));
  const dream = memory.recordDream({ title: 'Gold', summary: 'A gold dream.' });
  shows.setShowVoiceEngine(fakeEngine());
  const { showId, done } = shows.startShow(dream.id);
  await done;

  const sent = [];
  const performed = [];
  const broadcasts = [];
  const stops = [];
  let live = true;
  const player = shows.createShowPlayer({
    send: message => { sent.push(message); return true; }, isLive: () => live,
    perform: (cues, trace, options) => performed.push({ cues, trace, options }),
    stopPerformance: reason => stops.push(reason), broadcast: message => broadcasts.push(message), gapMs: 0,
  });
  live = false;
  assert.throws(() => player.play(showId), /turn on his audio/);
  live = true;
  player.play(showId);
  const show = shows.getShow(showId);
  const first = sent.filter(m => m.type === 'voice_chunk');
  const turnId = first[0].turnId;
  assert.ok(player.isShowTurn(turnId));
  assert.deepEqual([...new Set(first.map(m => m.sentence))], [1, 2, 3]);
  assert.deepEqual(performed[0].options, { voice: true, sentenceStartsMs: show.scenes[0].sentenceStartsMs });
  assert.equal(performed[0].trace.id, turnId);
  const start = broadcasts.find(m => m.type === 'dream_show_start');
  assert.equal(start.title, 'Gold');
  assert.deepEqual(start.scenes.map(item => item.image?.split('?')[0]), [1, 2, 3, 4].map(n => `/api/dreams/shows/${showId}/scene-${n}.png`));
  assert.deepEqual(start.scenes.map(item => item.detailImage?.split('?')[0]), [1, 2, 3, 4].map(n => `/api/dreams/shows/${showId}/scene-${n}-detail.png`));
  assert.deepEqual(broadcasts.find(m => m.type === 'dream_scene'), {
    type: 'dream_scene', showId, n: 1, turnId, durationMs: show.scenes[0].voiceMs, detailAtMs: shows.detailCutMs(show.scenes[0]),
    sentenceStartsMs: show.scenes[0].sentenceStartsMs, mentions: [],
  });
  assert.equal(shows.detailCutMs({ voiceMs: 12000, sentenceStartsMs: [0, 3000, 6600, 8000] }), 6600);
  assert.equal(shows.detailCutMs({ voiceMs: 12000, sentenceStartsMs: [0, 2200, 9600] }), 6000);
  assert.deepEqual(broadcasts.find(m => m.type === 'stage_delivery'), { type: 'stage_delivery', turnId, reaction: 'joy', intensity: 3, durationMs: show.scenes[0].voiceMs });
  // Only the scene opening adds an entrance beat. The close-up has no separate performance.
  assert.deepEqual(performed[0].cues.map(cue => cue.id), ['chuckle', 'brow_raise', 'eyes_glance_left', 'brow_raise', 'head_shake']);
  assert.equal(performed[0].cues[2].timing, 'then', 'the scene’s first move follows the entrance');
  assert.ok(sent.some(m => m.type === 'voice_end' && m.turnId === turnId));
  assert.deepEqual(player.status(), { showId, scene: 1, of: 4 });

  player.played({ turnId, seq: 0, complete: true });
  await tick();
  assert.equal(player.status().scene, 1, 'only the last phrase of a scene moves the show on');
  player.played({ turnId, seq: show.scenes[0].phrases.length - 1, complete: true });
  await tick();
  assert.equal(player.status().scene, 2);
  const secondTurn = sent.at(-1).turnId;
  assert.notEqual(secondTurn, turnId);

  player.played({ turnId: secondTurn, seq: show.scenes[1].phrases.length - 1, complete: true });
  await tick();
  assert.equal(player.status().scene, 3);
  assert.deepEqual(performed[2].cues.map(cue => cue.id), ['chuckle', 'brow_raise'], 'a scene without actions still gets its entrance');

  assert.equal(player.stop('Brad started a chat turn.'), true);
  assert.ok(sent.some(m => m.type === 'voice_stop' && m.turnId === sent.at(-2).turnId));
  assert.deepEqual(stops, ['Brad started a chat turn.']);
  assert.deepEqual(broadcasts.slice(-2), [{ type: 'stage_delivery_stop' }, { type: 'dream_show_end' }]);
  assert.equal(player.status(), null);

  const db = memory.getDb();
  const legacy = JSON.parse(db.prepare('SELECT script_json FROM dream_shows WHERE id = ?').get(showId).script_json);
  for (const item of legacy.scenes) delete item.detailShot;
  db.prepare('UPDATE dream_shows SET script_json = ? WHERE id = ?').run(JSON.stringify(legacy), showId);
  await shows.startPainting(showId).done;
  player.play(showId);
  assert.ok(broadcasts.findLast(m => m.type === 'dream_show_start').scenes.every(item => item.image && !item.detailImage),
    'old shows still use their original pictures without backfilling');
  assert.equal(broadcasts.findLast(m => m.type === 'dream_scene').detailAtMs, null);
  player.stop();

  // On the chat's stage the dream window opens first and the story starts a beat later.
  const waiting = [];
  const leadIn = shows.createShowPlayer({
    send: message => { waiting.push(message); return true; }, isLive: () => true, perform() {}, stopPerformance() {},
    broadcast: message => waiting.push(message), gapMs: 0, leadInMs: () => 20,
  });
  leadIn.play(showId);
  assert.ok(waiting.some(m => m.type === 'dream_show_start'), 'the dream window opens at once');
  assert.ok(!waiting.some(m => m.type === 'voice_chunk' || m.type === 'dream_scene'), 'the story waits');
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.ok(waiting.some(m => m.type === 'dream_scene'), 'then he starts telling it');
  leadIn.stop();
});

test('a refused picture gets one gentler rewrite, then a soft card; a picture can be painted again on its own', async (t) => {
  const { memory, shows } = await setup(t);
  const prompts = [];
  let failCloseUp = false;
  const refuse = () => Response.json({ error: { code: 'moderation_blocked', message: 'Rejected by the safety system.' } }, { status: 400 });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);
    if (isImage(url)) {
      prompts.push(body.prompt);
      if (failCloseUp && body.prompt.includes('scene 1.') && body.prompt.includes('close-up')) {
        return Response.json({ error: { message: 'Server overloaded' } }, { status: 500 });
      }
      if (body.prompt.includes('scene 2') || body.prompt.includes('SCARY')) return refuse();
      if (body.prompt.includes('scene 4')) return Response.json({ error: { message: 'Server overloaded' } }, { status: 500 });
      return picture();
    }
    const system = body.messages[0].content;
    if (system.includes('declined to draw')) {
      const { image } = JSON.parse(body.messages[1].content);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ image: image.includes('scene 2')
        ? 'A gentle bunny lantern over a sleepy town, retold kindly.' : 'Still SCARY.' }) }, finish_reason: 'stop' }] });
    }
    const content = JSON.stringify({ palette: 'peach', scenes: [scene(1), scene(2), scene(3, { image: 'Something SCARY on the roof.' }), scene(4)] });
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
  });
  shows.setShowVoiceEngine(fakeEngine());
  const dream = memory.recordDream({ title: 'Peach', summary: 'A peach dream.' });
  await shows.startShow(dream.id).done;
  let [show] = shows.getShowConsole().shows;
  assert.equal(show.status, 'ready', 'missing pictures never stop the show from being playable');
  assert.deepEqual(show.scenes.map(scene => scene.imageStatus), ['ready', 'ready', 'fallback', 'failed']);
  assert.equal(show.scenes[1].image, 'A gentle bunny lantern over a sleepy town, retold kindly.', 'the gentler scene is kept');
  assert.match(show.scenes[3].imageError, /Server overloaded/);
  assert.equal(fs.existsSync(shows.scenePicturePath(show.id, 3)), false);

  const before = prompts.length;
  await shows.startPainting(show.id, 1).done;
  assert.equal(prompts.length, before + 1, 'redoing the wide shot paints only that shot');
  const wideBefore = shows.getShow(show.id).scenes[0].paintedAt;
  failCloseUp = true;
  await shows.startPainting(show.id, 1, 'detail').done;
  assert.equal(prompts.length, before + 2, 'redoing the close-up paints only that shot');
  assert.equal(shows.getShow(show.id).scenes[0].paintedAt, wideBefore);
  assert.equal(shows.getShow(show.id).scenes[0].detailShot.imageStatus, 'ready', 'failed repaint keeps the saved shot');
  assert.match(shows.getShow(show.id).scenes[0].detailShot.imageError, /Server overloaded/);
  assert.deepEqual(fs.readFileSync(shows.scenePicturePath(show.id, 1, 'detail')), PNG);
  const beforeRetry = prompts.length;
  await shows.startPainting(show.id).done;
  assert.equal(prompts.length - beforeRetry, 6, 'only the two declined and two failed shots are retried');
  assert.throws(() => shows.startPainting(show.id, 9), /scene was not found/);
});

test('the entrance beat fits under the stage’s cue limit by replacing the scene’s own opening moves first', async (t) => {
  const { shows } = await setup(t);
  for (const reaction of Object.keys(shows.SCENE_ENTRANCES)) {
    assert.equal(shows.sceneCuesWithEntrance({ reaction, cues: [] }).length, 2, `${reaction} has a real entrance move`);
  }
  const limit = 60;
  const busy = { reaction: 'excitement', cues: Array.from({ length: limit }, (_, i) => ({ id: i % 2 ? 'head_shake' : 'eyes_glance_left', sentence: 1 + Math.floor(i / 3) })) };
  const cues = shows.sceneCuesWithEntrance(busy);
  assert.equal(cues.length, limit);
  assert.deepEqual(cues.slice(0, 2).map(cue => cue.id), ['double_take', 'brow_raise']);
  assert.equal(cues.filter(cue => cue.sentence === 1).length, 3, 'the entrance takes the place of opening moves');
  assert.equal(cues.filter(cue => cue.sentence === 20).length, 3, 'later sentences keep all their moves');
});
