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
