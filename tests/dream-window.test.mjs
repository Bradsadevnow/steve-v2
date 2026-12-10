import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneMentions } from '../server/dream-show.mjs';
import { DreamWindow, LINGER_SENTENCES, thoughtSide } from '../public/js/dream-window.js';

const NODES = [
  { id: 201, type: 'character', name: 'Auditor Brad', aliases_json: '[]' },
  { id: 647, type: 'character', name: 'Gerald, Lord of the Quarterly Review', aliases_json: '["Gerald"]' },
  { id: 649, type: 'artifact', name: 'Blade of Fiscal Responsibility', aliases_json: '["the Blade"]' },
  { id: 272, type: 'place', name: 'Unicorn Warehouse Market', aliases_json: '[]' },
  { id: 900, type: 'character', name: 'Keeper', aliases_json: '[]' },
  { id: 901, type: 'character', name: 'Unpainted Pete', aliases_json: '[]' },
];
const fakeDb = { prepare: sql => ({ all: () => sql.includes('imagination_dream_nodes') ? [{ node_id: 201 }, { node_id: 649 }] : NODES }) };
const painted = id => id !== 901;

test('each sentence of a dream scene names the painted world pieces it mentions', () => {
  const scene = {
    phrases: [
      { sentence: 1, text: 'I was back in the Unicorn Warehouse Market,' },
      { sentence: 1, text: 'and Auditor Brad was waiting.' },
      { sentence: 2, text: 'Then Gerald stormed in with the blade of fiscal responsibility!' },
      { sentence: 3, text: 'Unpainted Pete waved. The keeper of nothing shrugged.' },
      { sentence: 4, text: 'Keeper smiled.' },
    ],
    sentenceStartsMs: [0, 2400, 5100, 7000],
  };
  const beats = sceneMentions(scene, { db: fakeDb, painted });
  assert.deepEqual(beats.map(beat => [beat.sentence, beat.atMs, beat.pieces.map(piece => piece.id)]), [
    [1, 0, [201, 272]],
    [2, 2400, [647, 649]],
    [4, 7000, [900]],
  ], 'unpainted pieces never show, and a one-word name only matches as written');
  assert.equal(beats[1].pieces[0].anchor, '/api/imagination/anchors/647');
  // A show recorded before sentences were kept still gets its thoughts, sentence by sentence.
  assert.deepEqual(sceneMentions({ lines: 'Nothing here. Gerald arrived!' }, { db: fakeDb, painted }).map(beat => beat.sentence), [2]);
  // This dream's own pieces also come up by their telling word, the way he actually talks.
  const told = { lines: 'Then this auditor guy shows up. A blade of light. The lord of nothing waved.' };
  assert.deepEqual(sceneMentions(told, { db: fakeDb, painted }).map(beat => beat.sentence), [], 'other dreams’ pieces need their name');
  assert.deepEqual(sceneMentions(told, { db: fakeDb, painted, dreamId: 8 }).map(beat => [beat.sentence, beat.pieces.map(piece => piece.id)]),
    [[1, [201]], [2, [649]]], 'a plain word like “lord” never brings Gerald');
  // Once GPT has cast the show, its reading wins: it knows the finance sword is the Blade.
  const cast = { ...told, lines: 'He swung a giant finance sword.', cast: [{ sentence: 1, ids: [649, 901, 5555] }] };
  assert.deepEqual(sceneMentions(cast, { db: fakeDb, painted, dreamId: 8 }).map(beat => beat.pieces.map(piece => piece.id)), [[649]]);
  assert.equal(thoughtSide('character'), 'right');
  assert.equal(thoughtSide('artifact'), 'left');
  assert.equal(thoughtSide('place'), null);
});

class FakeClassList {
  constructor() { this.set = new Set(); }
  add(...names) { names.forEach(name => this.set.add(name)); }
  remove(...names) { names.forEach(name => this.set.delete(name)); }
  toggle(name, on = !this.set.has(name)) { if (on) this.set.add(name); else this.set.delete(name); return on; }
  contains(name) { return this.set.has(name); }
}
class FakeElement {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.style = { setProperty() {} }; this.classList = new FakeClassList(); this.textContent = ''; }
  set className(value) { this.classList = new FakeClassList(); String(value).split(/\s+/).filter(Boolean).forEach(name => this.classList.add(name)); }
  append(...nodes) { nodes.forEach(node => { node.parent = this; this.children.push(node); }); }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(node => node !== this); }
  setAttribute() {}
  addEventListener() {}
  get firstElementChild() { return this.children[0]; }
}
const fakeDocument = () => ({ head: new FakeElement('head'), body: new FakeElement('body'), createElement: tag => new FakeElement(tag), defaultView: null });

test('dream petals appear once per entrance and clear on a stop or reduced motion', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const document = fakeDocument();
  const window = new DreamWindow(document, { sparkle: () => 'cozy' });
  const scene = n => ({ showId: 8, n, turnId: 'petals-' + n });
  const show = { showId: 8, scenes: [{ image: '/a.png' }, { image: '/b.png' }] };
  window.start(show);
  window.scene(scene(1));
  const entrance = window.entryPetals;
  assert.equal(entrance.children.length, 10);
  window.scene(scene(2));
  assert.equal(window.entryPetals, entrance, 'the next scene does not restart the transition');
  t.mock.timers.tick(1800);
  assert.equal(window.entryPetals, null);
  window.start(show);
  window.scene(scene(1));
  assert.ok(window.entryPetals);
  window.end(true);
  assert.equal(window.entryPetals, null);
  document.defaultView = { matchMedia: () => ({ matches: true }) };
  window.start(show);
  window.scene(scene(1));
  assert.equal(window.entryPetals, null);
  window.end(true);
});

test('the imagination window fills the stage with the dream and brings his thoughts in and out', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const document = fakeDocument();
  const active = [];
  const window = new DreamWindow(document, { sparkle: () => 'off', onActive: on => active.push(on) });
  window.start({ showId: 7, title: 'The Human Surcharge', scenes: [{ n: 1, reaction: 'joy', image: '/a.png', detailImage: null }, { n: 2, reaction: 'anger', image: '/b.png' }] });
  const brad = { id: 201, type: 'character', name: 'Auditor Brad', anchor: '/api/imagination/anchors/201' };
  const gerald = { id: 647, type: 'character', name: 'Gerald', anchor: '/api/imagination/anchors/647' };
  const blade = { id: 649, type: 'artifact', name: 'Blade of Fiscal Responsibility', anchor: '/api/imagination/anchors/649' };
  const market = { id: 272, type: 'place', name: 'Unicorn Warehouse Market', anchor: '/api/imagination/anchors/272' };
  window.scene({ showId: 7, n: 1, turnId: 'dream-7-1', durationMs: 20000, sentenceStartsMs: [0, 2000, 4000, 6000, 8000, 10000],
    mentions: [{ sentence: 1, pieces: [brad] }, { sentence: 2, pieces: [gerald, blade] }, { sentence: 3, pieces: [market] }] });
  assert.deepEqual(active, [true], 'the stage hands over to the dream');
  assert.ok(window.root.classList.contains('visible'));
  assert.ok(window.title.classList.contains('shown'));

  t.mock.timers.tick(0);
  assert.equal(window.bubbles.right.piece.id, 201, 'Brad appears beside him as he is named');
  assert.ok(window.bubbles.right.node.classList.contains('shown'), 'it appears without waiting on animation frames');
  window.hear('dream-7-1', 2);
  assert.equal(window.bubbles.right.piece.id, 647, 'Gerald takes his place');
  assert.equal(window.bubbles.left.piece.id, 649, 'the Blade materializes on the other side');
  const leaving = window.thoughts.children.find(node => node.dataset.piece === '201');
  assert.ok(leaving.classList.contains('leaving'));
  t.mock.timers.tick(2000);
  assert.equal(window.beat.heard.size, 2, 'a sentence already heard is not replayed by the clock');
  t.mock.timers.tick(2000);
  assert.equal(window.current, window.placeSlides.get(272), 'naming a place dissolves the stage into it');
  t.mock.timers.tick(2000 * LINGER_SENTENCES);
  assert.equal(window.bubbles.right, null, 'a thought fades once he stops talking about it');
  assert.equal(window.bubbles.left, null);

  window.scene({ showId: 7, n: 2, turnId: 'dream-7-2', durationMs: 9000, sentenceStartsMs: [0], mentions: [{ sentence: 1, pieces: [blade] }] });
  t.mock.timers.tick(0);
  assert.equal(window.bubbles.left.piece.id, 649);
  window.hear('dream-7-1', 4);
  assert.equal(window.beat.turnId, 'dream-7-2', 'an old scene’s sentences are ignored');
  window.end();
  assert.deepEqual(active, [true, false], 'his own stage comes back');
  assert.equal(window.bubbles.left, null);
  assert.ok(!window.root.classList.contains('visible'));
});
