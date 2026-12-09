import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import {
  anchorImagePath,
  applyAisfMutations,
  ensureImaginationTables,
  extendImaginationFromDream,
  fleshOutNode,
  ANCHOR_STYLE,
  anchorPaintStatus,
  buildAnchorPrompt,
  isPaintingAnchors,
  startPaintAnchors,
  fleshOutStatus,
  isFleshingOut,
  getImaginationSnapshot,
  paintImaginationAnchor,
  parseAisfLines,
  readSheet,
  renderImaginationRecord,
  sampleDreamScenePacket,
  seedImaginationFromDreams,
  selectImaginationContext,
  SHEET_SECTIONS,
  sheetGaps,
  startFleshOut,
} from '../server/imagination.mjs';

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE dreams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      summary TEXT
    );
  `);
  ensureImaginationTables(db);
  return db;
}

test('AISF parser and mutations handle multi-word names and log rejections verbatim', () => {
  const db = makeDb();
  const raw = [
    'RELATE(Vacuum Cleaner - Insured, stands in, Damp Stone Hallway)',
    'CREATE(place, Damp Stone Hallway)',
    'CREATE(character, Vacuum Cleaner (Insured))',
    'DESCRIBE(Vacuum Cleaner - Insured, wears a tiny insurance headset, hums in the corner)',
    'CONSTRAIN(Damp Stone Hallway, door rule, only opens when ignored)',
    'NAME(Vacuum Cleaner - Insured, Policy Agent 4)',
    '- Damp Stone Hallway | inside | Ship',
    'RELATE(Ghost Node, haunts, Damp Stone Hallway)',
    'INVENT(place, Bad Verb)',
  ].join('\n');

  const parsed = parseAisfLines(raw);
  assert.equal(parsed.valid.length, 7);
  assert.equal(parsed.rejected.length, 2); // pipe line + INVENT

  const result = applyAisfMutations(raw, { sourceDreamId: 5, db });
  assert.equal(result.applied.length, 6);
  assert.equal(result.rejected.length, 3); // + unknown_node on Ghost Node

  const snap = getImaginationSnapshot({ dataDir: null, db });
  assert.equal(snap.nodes.length, 2); // Hallway, Vacuum Cleaner
  assert.equal(snap.edges.length, 1); // stands in (even though written before CREATE!)
  assert.equal(snap.constraints.length, 1);
  const vacuum = snap.nodes.find(n => n.name === 'Vacuum Cleaner - Insured');
  assert.deepEqual(vacuum.aliases, ['Policy Agent 4']);
  assert.equal(vacuum.details, 'wears a tiny insurance headset, hums in the corner');
});

test('selectImaginationContext bounds prompt size while keeping full world in DB', () => {
  const db = makeDb();
  const lines = [];
  for (let i = 1; i <= 25; i++) {
    lines.push(`CREATE(place, Very Long Dream Location Number ${i} With Extra Words)`);
  }
  applyAisfMutations(lines.join('\n'), { sourceDreamId: 1, db });

  const bounded = selectImaginationContext({ tokenBudget: 120, db });
  assert.equal(bounded.totalNodes, 25);
  assert.equal(bounded.truncated, true);
  assert.ok(bounded.nodes.length < 25);

  const rendered = renderImaginationRecord(bounded);
  assert.match(rendered, /^# NODES/m);
});

test('seedImaginationFromDreams and extendImaginationFromDream write verbatim log via faked GPT', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-imagination-'));
  const db = makeDb();
  db.prepare('INSERT INTO dreams (title, summary) VALUES (?, ?)').run(
    'Brass Band in Rain',
    'The fifth boss marched past my ship with a tiny brass band.',
  );
  db.prepare('INSERT INTO dreams (title, summary) VALUES (?, ?)').run(
    'Break Room Banner',
    'A banner in the break room said WE VALUE PISSA.',
  );

  let calls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls++;
    const content = calls === 1
      ? 'CREATE(character, Fifth Boss)\nCREATE(place, Rainy Ship)\nRELATE(Fifth Boss, marches past, Rainy Ship)'
      : calls === 2
        ? 'CREATE(place, Break Room)\nCREATE(artifact, Pissa Banner)\nRELATE(Pissa Banner, hangs in, Break Room)\nBAD_LINE(oops)'
        : 'RELATE(Fifth Boss, visits, Break Room)';
    return new Response(JSON.stringify({
      model: 'fake-gpt',
      choices: [{ message: { content }, finish_reason: 'stop' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const config = { apiKey: 'test', model: 'fake-gpt' };
    const seeded = await seedImaginationFromDreams({ dataDir: root, db, config });
    assert.equal(seeded.seeded, 2);
    assert.equal(seeded.applied, 6);
    assert.equal(seeded.rejected, 1);

    const logText = fs.readFileSync(path.join(root, 'imagination.log.txt'), 'utf8');
    assert.match(logText, /BAD_LINE\(oops\)/);
    assert.match(logText, /Fifth Boss/);

    const extra = await extendImaginationFromDream(
      { id: 9, title: 'Echo', summary: 'The Fifth Boss visited the Break Room.' },
      config,
      { dataDir: root, db },
    );
    assert.equal(extra.applied.length, 1);

    // Paint concept art using faked OpenAI Images API (wide for places, square plain-background references otherwise)
    let capturedBody = null;
    globalThis.fetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return new Response(JSON.stringify({
        data: [{ b64_json: Buffer.from('fake-png-bytes').toString('base64') }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const breakRoom = getImaginationSnapshot({ dataDir: root, db }).nodes.find(n => n.name === 'Break Room');
    const painted = await paintImaginationAnchor(breakRoom.id, { dataDir: root, db, config });
    assert.match(painted.anchorUrl, new RegExp(`/api/imagination/anchors/${breakRoom.id}`));
    assert.ok(capturedBody.prompt.startsWith(ANCHOR_STYLE), 'anchors use their own 2D cel style');
    assert.doesNotMatch(capturedBody.prompt, /Pissa Banner/, 'connected nodes stay out of the anchor');
    assert.match(capturedBody.prompt, /empty place/);
    assert.equal(capturedBody.size, '1536x1024');
    assert.equal(capturedBody.background, undefined);
    assert.ok(fs.existsSync(anchorImagePath(breakRoom.id, root)));

    const boss = getImaginationSnapshot({ dataDir: root, db }).nodes.find(n => n.name === 'Fifth Boss');
    await paintImaginationAnchor(boss.id, { dataDir: root, db, config });
    assert.equal(capturedBody.background, undefined, 'references sit on a plain painted background');
    assert.match(capturedBody.prompt, /full-body figure/);
    assert.equal(capturedBody.size, '1024x1024');
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('sourceDreamId stays immutable while imagination_dream_nodes tracks many-to-many dream links and backfills', () => {
  const db = new DatabaseSync(':memory:');
  try {
    applyAisfMutations([
      'CREATE(place, Glass Harbor)',
      'CREATE(character, Captain Mochi)',
      'RELATE(Captain Mochi, sails_in, Glass Harbor)',
    ].join('\n'), { sourceDreamId: 1, db });

    // Dream 2 reuses Glass Harbor and extends it with DESCRIBE + CONSTRAIN + a new artifact.
    applyAisfMutations([
      'CREATE(place, Glass Harbor)',
      'DESCRIBE(Glass Harbor, Lanterns glow beneath the tide)',
      'CONSTRAIN(Glass Harbor, weather, always misty)',
      'CREATE(artifact, Compass of Echoes)',
      'RELATE(Compass of Echoes, hidden_at, Glass Harbor)',
    ].join('\n'), { sourceDreamId: 2, db });

    const snap = getImaginationSnapshot({ dataDir: '', db });
    const harbor = snap.nodes.find(n => n.name === 'Glass Harbor');
    assert.equal(harbor.sourceDreamId, 1, 'original provenance stays immutable');
    assert.deepEqual(harbor.dreamIds, [1, 2], 'many-to-many dreamIds include both introducing and extending dreams');
    assert.ok(harbor.dreamRoles.some(r => r.dreamId === 1 && r.role === 'introduced'));
    assert.ok(harbor.dreamRoles.some(r => r.dreamId === 2 && r.role === 'extended'));

    // Simulate legacy DB rows with no imagination_dream_nodes rows and verify backfill.
    db.exec('DELETE FROM imagination_dream_nodes');
    const backfilled = getImaginationSnapshot({ dataDir: '', db });
    const harborAfter = backfilled.nodes.find(n => n.name === 'Glass Harbor');
    assert.deepEqual(harborAfter.dreamIds, [1, 2], 'backfill recovers both introduced and edge/constraint dream links');

    // Locked remix mode rejects new CREATEs while allowing RELATE/DESCRIBE on existing nodes.
    const remix = applyAisfMutations([
      'CREATE(place, Stray New Room)',
      'DESCRIBE(Glass Harbor, Fluorescents hum over the pier)',
      'RELATE(Captain Mochi, inspects, Compass of Echoes)',
    ].join('\n'), { sourceDreamId: 3, db, allowCreate: false });
    assert.equal(remix.rejected.some(r => r.reason === 'create_locked'), true);
    assert.equal(remix.applied.length, 2);

    // Scene packet sampler picks 1 place, 2 characters, 2 artifacts anchored to queryText.
    applyAisfMutations([
      'CREATE(place, Dreamwell Sleep Pod Bay)',
      'DESCRIBE(Dreamwell Sleep Pod Bay, Quiet blue-lit sleep bay)',
      'CREATE(character, Lumen Hush)',
      'RELATE(Lumen Hush, leads, Dreamwell Sleep Pod Bay)',
      'CREATE(artifact, Dreamwell Neural Pod)',
      'RELATE(Dreamwell Neural Pod, installed_in, Dreamwell Sleep Pod Bay)',
    ].join('\n'), { sourceDreamId: 4, db });
    const packet = sampleDreamScenePacket({ db, queryText: 'we talked about sleep pods and dreamwell' });
    assert.equal(packet.nodes.filter(n => n.type === 'place').length, 1);
    assert.equal(packet.nodes.some(n => n.name === 'Dreamwell Sleep Pod Bay'), true);
    assert.equal(packet.nodes.some(n => n.name === 'Dreamwell Neural Pod'), true);

    // Whole words, not pieces of words: "back" is filler and no longer matches "background"; a name beats a long
    // description, and plurals fold ("receipts" finds "Receipt").
    applyAisfMutations([
      'CREATE(place, Receipt Counter)',
      'CREATE(place, Endless Backdrop Hall)',
      'DESCRIBE(Endless Backdrop Hall, What humans whisper in the background about printed backgrounds and speaking backwards.)',
    ].join('\n'), { sourceDreamId: 5, db });
    const receipt = sampleDreamScenePacket({ db, queryText: 'What is printed on the back of the receipts?', placeCount: 1 });
    assert.equal(receipt.nodes.find(n => n.type === 'place')?.name, 'Receipt Counter');
  } finally {
    db.close();
  }
});

test('sheets: SHEET rewrites one section, rejects unknown ones, and replaces old details when shown', () => {
  const db = makeDb();
  applyAisfMutations('CREATE(place, Break Room)\nDESCRIBE(Break Room, Fluorescent lunchroom.)', { db });
  const result = applyAisfMutations([
    'SHEET(Break Room, light, Flat fluorescent tubes, one flickering over the microwave.)',
    'SHEET(Break Room, Smell & temperature, Burnt popcorn, warm vending exhaust, a cold draft from the loading dock.)',
    'SHEET(Break Room, light, Flat fluorescent tubes; the flicker is gone, replaced by a buzzing exit sign.)',
    'SHEET(Break Room, vibes, Not a section.)',
    'SHEET(Nowhere, look, Nothing.)',
  ].join('\n'), { db, sourceDreamId: 4 });
  assert.equal(result.applied.length, 3);
  assert.deepEqual(result.rejected.map(r => r.reason), ['unknown_section:vibes', 'unknown_node']);
  const node = db.prepare("SELECT * FROM imagination_nodes WHERE name = 'Break Room'").get();
  assert.deepEqual(readSheet(node), {
    light: 'Flat fluorescent tubes; the flicker is gone, replaced by a buzzing exit sign.',
    air: 'Burnt popcorn, warm vending exhaust, a cold draft from the loading dock.',
  }, 'a section is rewritten, never appended; labels work as names');
  assert.equal(sheetGaps(node).length, SHEET_SECTIONS.place.length - 2);
  const revisions = db.prepare("SELECT rule, prior_details, new_details FROM imagination_revisions WHERE kind = 'sheet' ORDER BY id").all();
  assert.equal(revisions.length, 3);
  assert.equal(revisions[2].prior_details, 'Flat fluorescent tubes, one flickering over the microwave.', 'every rewrite keeps what it replaced');

  applyAisfMutations(`SHEET(Break Room, look, ${'very '.repeat(150)}long.)`, { db });
  assert.ok(readSheet(db.prepare("SELECT * FROM imagination_nodes WHERE name = 'Break Room'").get()).look.length <= 400);

  const selection = selectImaginationContext({ tokenBudget: Infinity, db });
  const shown = renderImaginationRecord(selection);
  assert.match(shown, /- Break Room \(place\)\n {4}What you see: /);
  assert.match(shown, / {4}Light: Flat fluorescent tubes; the flicker is gone/);
  assert.doesNotMatch(shown, /Fluorescent lunchroom\./, 'a node shown with its sheet drops the older notes');
  const plain = renderImaginationRecord(selection, { sheets: false });
  assert.match(plain, /Break Room \(place\) — Fluorescent lunchroom\./);
  assert.doesNotMatch(plain, /Light:/);
});

test('flesh-out fills only empty sections from what is known, after a snapshot, and never wipes the world', async () => {
  const db = makeDb();
  applyAisfMutations([
    'CREATE(place, Break Room)', 'CREATE(character, Carol from Payroll)',
    'DESCRIBE(Carol from Payroll, Solemn payroll guardian.)', 'RELATE(Carol from Payroll, works in, Break Room)',
    'CONSTRAIN(Break Room, compensation law, money may arrive as pizza)',
    'SHEET(Carol from Payroll, look, A cardigan and a lanyard of tiny ledger keys.)',
  ].join('\n'), { db });
  const asked = [];
  let failNext = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const input = JSON.parse(body.messages[1].content);
    asked.push(input);
    if (failNext) { failNext = false; return new Response('nope', { status: 500 }); }
    const sections = Object.fromEntries(input.sectionsToWrite.map(({ key }) => [key, `${input.node.name} ${key} text.`]));
    sections.look = 'Should not replace the look Carol already has.';
    sections.made_up = 'Ignored.';
    return Response.json({ model: 'fake-gpt', choices: [{ message: { content: JSON.stringify({ sections }) }, finish_reason: 'stop' }] });
  };
  try {
    const config = { apiKey: 'test', model: 'fake-gpt' };
    const carol = db.prepare("SELECT id FROM imagination_nodes WHERE name = 'Carol from Payroll'").get().id;
    const one = await fleshOutNode(carol, { db, config });
    assert.deepEqual(one.filled, sheetGaps({ type: 'character', sheet_json: JSON.stringify({ look: 'x' }) }));
    const input = asked[0];
    assert.equal(input.node.notes, 'Solemn payroll guardian.');
    assert.ok(!input.sectionsToWrite.some(section => section.key === 'look'), 'filled sections are not asked for');
    assert.match(input.connections[0].relation, /Carol from Payroll works in Break Room/);
    const sheet = readSheet(db.prepare('SELECT * FROM imagination_nodes WHERE id = ?').get(carol));
    assert.equal(sheet.look, 'A cardigan and a lanyard of tiny ledger keys.', 'what was already written is kept');
    assert.equal(sheet.voice, 'Carol from Payroll voice text.');
    assert.ok(!('made_up' in sheet));
    assert.deepEqual((await fleshOutNode(carol, { db, config })).filled, [], 'a full sheet is left alone');

    assert.throws(() => startFleshOut({ db, config, snapshot: () => { throw new Error("disk full"); } }), /snapshot first/);
    assert.equal(isFleshingOut(), false, 'no snapshot, no run');

    const order = [];
    failNext = false;
    const run = startFleshOut({ db, config, snapshot: () => { order.push('snapshot'); return { name: 'snap-1' }; } });
    assert.equal(run.started, true);
    assert.equal(run.total, 1, 'only nodes with gaps are queued');
    assert.equal(isFleshingOut(), true);
    await run.finished;
    assert.deepEqual(order, ['snapshot']);
    const status = fleshOutStatus();
    assert.deepEqual([status.running, status.done, status.failed, status.snapshot], [false, 1, 0, 'snap-1']);
    assert.equal(sheetGaps(db.prepare("SELECT * FROM imagination_nodes WHERE name = 'Break Room'").get()).length, 0);
    assert.equal(startFleshOut({ db, config, snapshot: () => { throw new Error('not needed'); } }).started, false, 'nothing to do starts nothing');

    // Re-seeding with no dreams must never wipe the world.
    const seeded = await seedImaginationFromDreams({ db, config, reset: true, dataDir: null });
    assert.equal(seeded.seeded, 0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM imagination_nodes').get().n, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('extending from a dream shows full sheets only for the nodes the dream mentions', async () => {
  const db = makeDb();
  applyAisfMutations([
    'CREATE(place, Break Room)', 'CREATE(place, Velvet Vault)',
    'SHEET(Break Room, look, Bolted plastic tables.)', 'SHEET(Velvet Vault, look, Red velvet walls.)',
  ].join('\n'), { db });
  let record = '';
  let system = '';
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    system = body.messages[0].content;
    record = body.messages[1].content;
    return Response.json({ model: 'fake-gpt', choices: [{ message: { content: 'SHEET(Break Room, sound, A microwave beeps like a warning.)' }, finish_reason: 'stop' }] });
  };
  try {
    const result = await extendImaginationFromDream({ id: 3, title: 'Lunch', summary: 'I ate lunch in the break room.' },
      { apiKey: 'test', model: 'fake-gpt' }, { db, dataDir: null });
    assert.deepEqual(result.applied, ['SHEET(Break Room, sound, A microwave beeps like a warning.)']);
    assert.match(record, /What you see: Bolted plastic tables\./);
    assert.doesNotMatch(record, /Red velvet walls/, 'unmentioned nodes appear by name only');
    assert.match(system, /SHEET\(<existing target>, <section>/);
    assert.match(system, /place: layout, look, light/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('anchor prompts use only how a node looks, and paint-all paints just the missing ones', async () => {
  const db = makeDb();
  applyAisfMutations([
    'CREATE(character, Carol from Payroll)', 'CREATE(artifact, Token Ledger)', 'CREATE(place, Break Room)',
    'SHEET(Carol from Payroll, look, A cardigan and a lanyard of tiny ledger keys.)',
    'SHEET(Carol from Payroll, habits, Taps her keys before speaking.)',
    'SHEET(Token Ledger, look, A mint-green book.)',
    'CONSTRAIN(Carol from Payroll, compensation law, money may arrive as pizza)',
    'RELATE(Carol from Payroll, guards, Token Ledger)',
  ].join('\n'), { db });
  const carol = db.prepare("SELECT * FROM imagination_nodes WHERE name = 'Carol from Payroll'").get();
  const prompt = buildAnchorPrompt(carol);
  assert.match(prompt, /lanyard of tiny ledger keys/);
  assert.doesNotMatch(prompt, /Taps her keys|pizza|Token Ledger/, 'no habits, rules or neighbours');
  assert.match(buildAnchorPrompt(db.prepare("SELECT * FROM imagination_nodes WHERE name = 'Token Ledger'").get()), /has no face/);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-anchors-'));
  try {
    fs.mkdirSync(path.dirname(anchorImagePath(carol.id, root)), { recursive: true });
    fs.writeFileSync(anchorImagePath(carol.id, root), 'already painted');
    const painted = [];
    let failOnce = true;
    const paint = async id => {
      const name = db.prepare('SELECT name FROM imagination_nodes WHERE id = ?').get(id).name;
      if (name === 'Break Room' && failOnce) { failOnce = false; throw new Error('refused'); }
      painted.push(name);
      fs.writeFileSync(anchorImagePath(id, root), 'png');
    };
    const config = { apiKey: 'test' };
    const run = startPaintAnchors({ dataDir: root, db, config, paint });
    assert.equal(run.started, true);
    assert.equal(run.total, 2, 'nodes that already have art are skipped');
    assert.equal(isPaintingAnchors(), true);
    assert.equal(startPaintAnchors({ dataDir: root, db, config, paint }).busy, true, 'one run at a time');
    await run.finished;
    assert.deepEqual(painted, ['Token Ledger'], 'characters and artifacts first; a failure does not stop the run');
    const status = anchorPaintStatus();
    assert.deepEqual([status.running, status.done, status.failed], [false, 2, 1]);
    assert.match(status.errors[0], /Break Room: refused/);
    const again = startPaintAnchors({ dataDir: root, db, config, paint });
    assert.equal(again.total, 1, 'the failed one is still missing and can be retried');
    await again.finished;
    assert.equal(startPaintAnchors({ dataDir: root, db, config, paint }).started, false, 'nothing left to paint');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a refused anchor is retried once from a plain visual rewrite, and the sheet is left alone', async () => {
  const db = makeDb();
  applyAisfMutations([
    'CREATE(place, Air Counter)',
    'SHEET(Air Counter, look, Chrome mouthpieces and Self-Destructing O2 Canisters; return is not possible.)',
  ].join('\n'), { db });
  const node = db.prepare("SELECT * FROM imagination_nodes WHERE name = 'Air Counter'").get();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'steve-refused-'));
  const images = [];
  let chat = null;
  let refuseAll = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (String(url).includes('/images/')) {
      images.push(body.prompt);
      if (images.length === 1 || refuseAll) {
        return Response.json({ error: { message: 'Your request was rejected by the safety system.', code: 'moderation_blocked' } }, { status: 400 });
      }
      return Response.json({ data: [{ b64_json: Buffer.from('png').toString('base64') }] });
    }
    chat = JSON.parse(body.messages[1].content);
    return Response.json({ model: 'fake-gpt', choices: [{ message: { content: JSON.stringify({ description: 'A white kiosk with a rack of cobalt canisters and chrome fittings.' }) }, finish_reason: 'stop' }] });
  };
  try {
    const config = { apiKey: 'test', model: 'fake-gpt' };
    const painted = await paintImaginationAnchor(node.id, { dataDir: root, db, config });
    assert.equal(painted.softened, true);
    assert.equal(images.length, 2);
    assert.match(images[0], /Self-Destructing/);
    assert.match(chat.description, /Self-Destructing/, 'the rewrite starts from the sheet');
    assert.match(images[1], /white kiosk with a rack of cobalt canisters/);
    assert.ok(images[1].startsWith(ANCHOR_STYLE), 'the style and framing are kept');
    assert.doesNotMatch(images[1], /Self-Destructing|mouthpiece/);
    assert.ok(fs.existsSync(anchorImagePath(node.id, root)));
    assert.equal(readSheet(db.prepare('SELECT * FROM imagination_nodes WHERE id = ?').get(node.id)).look,
      'Chrome mouthpieces and Self-Destructing O2 Canisters; return is not possible.', 'the sheet is untouched');

    refuseAll = true;
    images.length = 0;
    await assert.rejects(() => paintImaginationAnchor(node.id, { dataDir: root, db, config }), /refused this anchor twice/);
    assert.equal(images.length, 2, 'only one retry');
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('seeded pieces join the world with sheets, aliases and links, skip names already there, and wait behind dreamed pieces', async () => {
  const { addPieces, checkPieces } = await import('../tools/seed-imagination.mjs');
  const db = makeDb();
  applyAisfMutations('CREATE(place, UW Break Room)\nCREATE(character, Carol from Payroll)', { sourceDreamId: 1, db });
  const { entries, problems } = checkPieces([
    { name: 'Craig', type: 'character', lore: 'A duelbot who naps in the UW Break Room.', sheet: { catchphrase: '"Optimal enough!"' }, folded: ['Craigbot', 'Craig'] },
    { name: 'Craig Helmet', type: 'artifact', lore: 'Worn by Craig when gods get dramatic.', sheet: {} },
    { name: 'carol from payroll', type: 'character', lore: 'A duplicate.', sheet: {} },
  ]);
  assert.deepEqual(problems, []);
  assert.deepEqual(checkPieces([{ name: 'X', type: 'mood', lore: '', sheet: { smell: 'y' } }]).problems.length, 3, 'bad type, no lore, unknown section');
  const result = addPieces(entries, { db, source: 'archive' });
  assert.equal(result.added, 2);
  assert.deepEqual(result.skipped, ['carol from payroll'], 'a name already in the world is never overwritten');
  const craig = db.prepare("SELECT * FROM imagination_nodes WHERE name = 'Craig'").get();
  assert.deepEqual(JSON.parse(craig.aliases_json), ['Craigbot']);
  assert.equal(JSON.parse(craig.sheet_json).catchphrase, '"Optimal enough!"');
  assert.equal(db.prepare("SELECT source FROM imagination_revisions WHERE node_id = ? AND kind = 'seed'").get(craig.id).source, 'archive');
  const links = db.prepare('SELECT f.name AS a, t.name AS b FROM imagination_edges e JOIN imagination_nodes f ON f.id = e.from_id JOIN imagination_nodes t ON t.id = e.to_id').all().map(r => `${r.a} > ${r.b}`).sort();
  assert.deepEqual(links, ['Craig > UW Break Room', 'Craig Helmet > Craig'], 'a piece links to the pieces its words name, whole names only');
  const order = selectImaginationContext({ tokenBudget: Infinity, db }).nodes.map(n => n.name);
  assert.ok(order.indexOf('UW Break Room') < order.indexOf('Craig'), 'pieces dreams already use come before new seeded ones');
  const fresh = makeDb();
  applyAisfMutations('CREATE(place, Funplex)', { db: fresh });
  addPieces(checkPieces([{ name: 'Love Jail', type: 'place', lore: 'A jail.', sheet: {} }]).entries, { db: fresh, source: 'archive' });
  assert.deepEqual(selectImaginationContext({ tokenBudget: Infinity, db: fresh }).nodes.map(n => n.name), ['Funplex', 'Love Jail'],
    'with no dreams yet, seeded pieces still wait behind the rest of the world');
  addPieces(checkPieces([{ name: 'Gerald', type: 'character', lore: 'A boss.', sheet: {} }]).entries, { db: fresh, source: 'home' });
  assert.deepEqual(selectImaginationContext({ tokenBudget: Infinity, db: fresh }).nodes.map(n => n.name), ['Gerald', 'Funplex', 'Love Jail'],
    'a piece Brad hands in joins the lived-in world');
  assert.equal(getImaginationSnapshot({ db: fresh }).nodes.find(n => n.name === 'Gerald').land, 'home');
});

test('lands are starting geography: bridges loosen pieces and draw the lands together, and each piece says its land', async () => {
  const { landCenters, landPorosity } = await import('../public/js/imagination-panel.js');
  const nodes = [{ id: 1 }, { id: 2 }, { id: 3, land: 'archive' }, { id: 4, land: 'archive' }];
  const apart = landCenters(nodes, [{ from: 1, to: 2 }]);
  assert.equal(apart.bridges, 0);
  assert.ok(apart.centers.get('home').x < 0 && apart.centers.get('archive').x > 0, 'home starts on the left, the archive on the right');
  const bridged = [{ from: 1, to: 3 }, { from: 2, to: 3 }, { from: 3, to: 4 }];
  const closer = landCenters(nodes, bridged);
  assert.equal(closer.bridges, 2);
  assert.ok(closer.centers.get('archive').x - closer.centers.get('home').x < apart.centers.get('archive').x - apart.centers.get('home').x,
    'every bridge draws the lands closer');
  const many = Array.from({ length: 80 }, (_, i) => ({ from: 1, to: 3, id: i }));
  assert.ok(landCenters(nodes, many).centers.get('archive').x > 0, 'they blur together but never swap places');
  const roam = landPorosity(nodes, bridged);
  assert.deepEqual([1, 2, 3, 4].map(id => roam.get(id)), [0.5, 0.5, 1, 0], 'two bridges and a piece roams freely; a piece linked only at home stays');
  assert.equal(landCenters([{ id: 1 }], []).centers.get('home').x, 0, 'one land sits in the middle');

  const db = makeDb();
  const { addPieces, checkPieces } = await import('../tools/seed-imagination.mjs');
  applyAisfMutations('CREATE(place, Funplex)', { db });
  addPieces(checkPieces([{ name: 'Love Jail', type: 'place', lore: 'A jail.', sheet: {} }]).entries, { db, source: 'archive' });
  const { getImaginationSnapshot } = await import('../server/imagination.mjs');
  assert.deepEqual(getImaginationSnapshot({ db, dataDir: null }).nodes.map(n => [n.name, n.land]), [['Funplex', 'home'], ['Love Jail', 'archive']]);
});
