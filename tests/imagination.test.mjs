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
  getImaginationSnapshot,
  paintImaginationAnchor,
  parseAisfLines,
  renderImaginationRecord,
  sampleDreamScenePacket,
  seedImaginationFromDreams,
  selectImaginationContext,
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

    // Paint concept art using faked OpenAI Images API (opaque for places, transparent for characters/artifacts)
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
    assert.match(capturedBody.prompt, /Pissa Banner/, 'place prompt includes connected artifacts');
    assert.equal(capturedBody.background, undefined, 'place stays opaque');
    assert.ok(fs.existsSync(anchorImagePath(breakRoom.id, root)));

    const boss = getImaginationSnapshot({ dataDir: root, db }).nodes.find(n => n.name === 'Fifth Boss');
    await paintImaginationAnchor(boss.id, { dataDir: root, db, config });
    assert.equal(capturedBody.background, 'transparent', 'character uses transparent background');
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
  } finally {
    db.close();
  }
});
