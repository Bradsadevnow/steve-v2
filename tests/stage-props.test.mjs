import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  UW_PROP_CATALOG,
  UW_SET_CATALOG,
  clearStageProps,
  findStageProp,
  findStageSet,
  getActiveStageSet,
  listActiveStageProps,
  removeStageProp,
  setActiveStageSet,
  spawnStageProp,
} from '../server/stage-props.mjs';
import { createToolRuntime } from '../server/tools/runtime.mjs';
import { generateDreamImage, resolveSceneAnchorImages } from '../server/dream-show.mjs';
import { anchorImagePath } from '../server/imagination.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every prop in UW_PROP_CATALOG has an exported .glb file on disk', () => {
  assert.equal(UW_PROP_CATALOG.length, 21);
  for (const prop of UW_PROP_CATALOG) {
    const filePath = path.join(ROOT, 'public', prop.url.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing GLB file for ${prop.id}: ${filePath}`);
  }
});

test('every set in UW_SET_CATALOG has an exported .glb file on disk', () => {
  assert.equal(UW_SET_CATALOG.length, 23);
  for (const setDef of UW_SET_CATALOG) {
    const filePath = path.join(ROOT, 'public', setDef.url.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing set GLB file for ${setDef.id}: ${filePath}`);
  }
});

test('stage prop registry resolves by nodeId, id, or partial name and tracks anchors', () => {
  clearStageProps();
  assert.equal(listActiveStageProps().length, 0);

  assert.equal(findStageProp(195)?.id, 'executive_velvet_pillow');
  assert.equal(findStageProp('override_token_payout_button')?.nodeId, 226);
  assert.equal(findStageProp('denied stamp')?.nodeId, 267);

  const spawned = spawnStageProp(195, { anchor: 'TableCenter', scale: 1.2 });
  assert.ok(spawned);
  assert.equal(spawned.propId, 'executive_velvet_pillow');
  assert.equal(spawned.anchor, 'Anchor_TableCenter');
  assert.deepEqual(spawned.position, [0, 0, 0]);
  assert.equal(spawned.scale, 1.2);
  assert.equal(listActiveStageProps().length, 1);

  assert.equal(removeStageProp(195), 'executive_velvet_pillow');
  assert.equal(listActiveStageProps().length, 0);

  const breakRoom = findStageSet(185);
  assert.equal(breakRoom?.id, 'uw_break_room');
  assert.ok(breakRoom.anchors.includes('Anchor_TableCenter'));
  setActiveStageSet(185);
  assert.equal(getActiveStageSet().id, 'uw_break_room');
  setActiveStageSet('hostage_studio');
});

test('Steve tool runtime accepts stage_set, stage_prop, and stage_clear nominations', async () => {
  const rt = createToolRuntime();
  const events = [];
  rt.onStageAssetChange((receipt) => events.push(receipt.claim));

  rt.startTurn();
  const resSet = await rt.run(
    'NOMINATE what=stage/scene verb=stage_set args=set_id:uw_break_room',
    'Switching to the break room.',
  );
  assert.equal(resSet.decision, 'ACCEPT');

  rt.startTurn();
  const resProp = await rt.run(
    'NOMINATE what=stage/scene verb=stage_prop args=prop_id:executive_velvet_pillow;anchor:Anchor_TableCenter',
    'Putting the velvet pillow on the table.',
  );
  assert.equal(resProp.decision, 'ACCEPT');

  rt.startTurn();
  const resClear = await rt.run(
    'NOMINATE what=stage/scene verb=stage_clear args=',
    'Clearing the stage props.',
  );
  assert.equal(resClear.decision, 'ACCEPT');

  assert.equal(events.length, 3);
  assert.equal(events[0].verb, 'stage_set');
  assert.equal(events[1].verb, 'stage_prop');
  assert.equal(events[1].args.anchor, 'Anchor_TableCenter');
  assert.equal(events[2].verb, 'stage_clear');
});

test('Dream Theater resolves existing anchor PNGs and routes reference images to /v1/images/edits', async () => {
  const sampleAnchor = anchorImagePath(185);
  assert.ok(fs.existsSync(sampleAnchor), 'Expected anchor 185 PNG to exist');

  const fakeDb = {
    prepare(sql) {
      if (sql.includes('imagination_nodes')) {
        return {
          all: () => [
            { id: 185, type: 'place', name: 'UW Break Room', aliases_json: '[]' },
            { id: 195, type: 'artifact', name: 'Executive Velvet Pillow', aliases_json: '[]' },
          ],
        };
      }
      return { all: () => [] };
    },
  };
  const refs = resolveSceneAnchorImages(null, 'Inside UW Break Room with the Executive Velvet Pillow', { db: fakeDb });
  assert.equal(refs.length, 2);
  assert.equal(refs[0].imgPath, sampleAnchor);
  assert.equal(refs[0].name, 'UW Break Room');

  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      json: async () => ({ data: [{ b64_json: Buffer.from('fakepng').toString('base64') }] }),
    };
  };
  try {
    const outEdit = await generateDreamImage('Test scene', { apiKey: 'sk-test' }, { referencePaths: refs });
    assert.equal(outEdit.toString(), 'fakepng');
    assert.equal(calls[0].url, 'https://api.openai.com/v1/images/edits');
    assert.ok(calls[0].init.body instanceof FormData);
    assert.match(calls[0].init.body.get('prompt'), /\[1\] place: UW Break Room/);

    const outGen = await generateDreamImage('Test scene', { apiKey: 'sk-test' }, { referencePaths: [] });
    assert.equal(outGen.toString(), 'fakepng');
    assert.equal(calls[1].url, 'https://api.openai.com/v1/images/generations');
  } finally {
    globalThis.fetch = origFetch;
  }
});
