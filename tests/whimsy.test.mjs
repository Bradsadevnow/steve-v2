import test from 'node:test';
import { WHIMSY_GENRE_LABELS } from '../public/js/whimsy-genres.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  StageWhimsyPlayer,
  affectModulationFor,
  bedGainForVolume,
  compileWhimsySession,
  dreamGenreForReaction,
  grooveTempoFor,
  LULLABY_GENRE,
  LULLABY_MODULATION,
  lullabyFor,
} from '../public/js/stage-whimsy.js';

const VENDOR_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/whimsy');

function makeFakeAudioContext() {
  const param = (initial = 0) => {
    const p = {
      value: initial,
      calls: [],
      setValueAtTime(v, t) { p.value = v; p.calls.push(['set', v, t]); },
      exponentialRampToValueAtTime(v, t) { p.value = v; p.calls.push(['exp', v, t]); },
      linearRampToValueAtTime(v, t) { p.value = v; p.calls.push(['lin', v, t]); },
      setTargetAtTime(v, t, tau) { p.value = v; p.calls.push(['target', v, t, tau]); },
      cancelScheduledValues() {},
    };
    return p;
  };
  const node = (extra = {}) => ({
    connect(target) { return target; },
    disconnect() {},
    start() {},
    stop() {},
    ...extra,
  });
  return {
    state: 'running',
    sampleRate: 44100,
    currentTime: 0,
    destination: node(),
    resume: async () => {},
    createGain: () => node({ gain: param(1) }),
    createOscillator: () => node({ type: 'sine', frequency: param(440), detune: param(0) }),
    createBiquadFilter: () => node({ type: 'lowpass', frequency: param(1000), Q: param(1) }),
    createStereoPanner: () => node({ pan: param(0) }),
    createDynamicsCompressor: () => node({ threshold: param(-18), knee: param(18), ratio: param(5) }),
    createConvolver: () => node({ buffer: null, normalize: false }),
    createDelay: () => node({ delayTime: param(0.25) }),
    createBuffer: (ch, len) => ({
      sampleRate: 44100,
      numberOfChannels: ch,
      length: len,
      getChannelData: () => new Float32Array(len),
    }),
    createBufferSource: () => node({ buffer: null, loop: false, playbackRate: param(1) }),
  };
}

test('vendored Whimsy spells compile deterministically for a phrase and genre', () => {
  const spells = {
    oracle: fs.readFileSync(path.join(VENDOR_DIR, 'oracle.lol'), 'utf8'),
    beat: fs.readFileSync(path.join(VENDOR_DIR, 'beat.mal'), 'utf8'),
    bass: fs.readFileSync(path.join(VENDOR_DIR, 'bass.bf'), 'utf8'),
    harmony: fs.readFileSync(path.join(VENDOR_DIR, 'harmony.bfg'), 'utf8'),
    piet: fs.readFileSync(path.join(VENDOR_DIR, 'pad.piet'), 'utf8'),
    fractran: fs.readFileSync(path.join(VENDOR_DIR, 'chimes.frac'), 'utf8'),
    chant: fs.readFileSync(path.join(VENDOR_DIR, 'chant.spl'), 'utf8'),
    conductor: fs.readFileSync(path.join(VENDOR_DIR, 'conductor.i'), 'utf8'),
    rulebooks: fs.readFileSync(path.join(VENDOR_DIR, 'rulebooks.ni'), 'utf8'),
  };

  const a = compileWhimsySession(spells, { phrase: 'velvet midnight rain', genre: 'neo_soul' });
  const b = compileWhimsySession(spells, { phrase: 'velvet midnight rain', genre: 'neo_soul' });
  assert.equal(a.score.name, b.score.name);
  assert.deepEqual(a.conducted.melody, b.conducted.melody);
  assert.equal(a.arrangement.channelMasks.length, 12);

  const c = compileWhimsySession(spells, { phrase: 'velvet midnight rain', genre: 'creature' });
  assert.equal(c.genre, 'creature');
  assert.equal(Object.keys(WHIMSY_GENRE_LABELS).length, 23);
});

test('whimsy bed helpers compute dream genre, ducked gain, and folded tempo', () => {
  assert.equal(dreamGenreForReaction('happy'), 'vaudeville_waltz');
  assert.equal(dreamGenreForReaction('curious.wonder'), 'gamelan_pelog');
  assert.equal(dreamGenreForReaction('nervous'), 'gothic_horror');
  assert.equal(dreamGenreForReaction('sad'), 'modal_drone');
  assert.equal(dreamGenreForReaction('unknown'), 'silent_film_lydian');

  const full = bedGainForVolume(50, { ducked: false });
  const ducked = bedGainForVolume(50, { ducked: true });
  assert.ok(full > 0.05 && full < 0.35);
  assert.ok(Math.abs(ducked / full - 0.28) < 0.01);
  assert.equal(bedGainForVolume(0), 0.0001);

  assert.equal(grooveTempoFor(45), 90);
  assert.equal(grooveTempoFor(180), 90);
  assert.equal(grooveTempoFor(180, 124), 124);
});

test('StageWhimsyPlayer starts bed music, ducks on voice, scores dreams, and stops cleanly', async () => {
  const classes = new Set();
  const badge = {
    hidden: true,
    textContent: '',
    addEventListener() {},
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
    },
  };
  const timers = new Map();
  let nextId = 1;
  const ctx = makeFakeAudioContext();
  const player = new StageWhimsyPlayer({
    badgeEl: badge,
    baseUrl: VENDOR_DIR,
    createContext: () => ctx,
    fetchImpl: async (url) => ({ ok: true, text: async () => fs.readFileSync(url, 'utf8') }),
    setIntervalFn: (fn) => { const id = nextId++; timers.set(id, fn); return id; },
    clearIntervalFn: (id) => timers.delete(id),
    setTimeoutFn: () => 0,
    clearTimeoutFn: () => {},
  });

  player.applyState({ playing: true, phrase: 'neon tea kettle', genre: 'neo_soul', volume: 40, tempo: null, dreamAutoScore: true });
  await new Promise(r => setTimeout(r, 40));
  assert.ok(player.transport);
  assert.equal(badge.hidden, false);
  assert.match(badge.textContent, /Neo-Soul Lo-Fi/);
  const baseScoreName = player.transport.score.name;

  player.setVoiceDucking(true);
  assert.equal(classes.has('ducked'), true);
  assert.ok(player.transport.output.gain.calls.some(c => c[0] === 'target' && c[1] < bedGainForVolume(40)));

  player.setVoiceDucking(false);
  assert.equal(classes.has('ducked'), false);

  player.startDream({ title: 'The Glass Clocktower', reaction: 'curious' });
  await new Promise(r => setTimeout(r, 40));
  assert.match(badge.textContent, /Dream score:.*Javanese Gamelan Pelog/);

  player.endDream();
  await new Promise(r => setTimeout(r, 40));
  assert.equal(player.transport.score.name, baseScoreName);

  player.applyState({ playing: false });
  assert.equal(player.transport, null);
  assert.equal(badge.hidden, true);
});

test('affectModulationFor is read-only, bounded, and slews smoothly without replacing the piece', async () => {
  const baseline = Object.freeze({ joy: 0.35, sadness: 0.05, anger: 0.02, anxiety: 0.08, excitement: 0.25, curiosity: 0.4 });
  const frozenMood = Object.freeze({ joy: 0.9, sadness: 0.05, anger: 0.2, anxiety: 0.6, excitement: 0.95, curiosity: 0.8, baseline });
  const mod = affectModulationFor(frozenMood);
  assert.ok(mod.tempoFactor > 1 && mod.tempoFactor <= 1.28);
  assert.ok(mod.mutation > 0 && mod.mutation <= 5);
  assert.ok(mod.consonanceStrictness >= 3 && mod.consonanceStrictness <= 9);
  assert.ok(mod.gainFactor >= 0.55 && mod.gainFactor <= 1.25);

  // Minor affect delta causes only gentle modulation.
  const minorMod = affectModulationFor({ joy: 0.37, sadness: 0.05, anger: 0.02, anxiety: 0.09, excitement: 0.27, curiosity: 0.42, baseline });
  assert.ok(Math.abs(minorMod.tempoFactor - 1) < 0.03);
  assert.ok(Math.abs(minorMod.gainFactor - 1) < 0.03);

  const ctx = makeFakeAudioContext();
  const player = new StageWhimsyPlayer({
    baseUrl: VENDOR_DIR,
    createContext: () => ctx,
    fetchImpl: async (url) => ({ ok: true, text: async () => fs.readFileSync(url, 'utf8') }),
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
    setTimeoutFn: () => 0,
    clearTimeoutFn: () => {},
  });
  player.applyState({ playing: true, phrase: 'velvet midnight rain', genre: 'neo_soul', volume: 35, dreamAutoScore: true });
  await new Promise(r => setTimeout(r, 40));
  const initialScoreName = player.transport.score.name;
  const initialGenre = player.transport.genre;

  player.setAffect(frozenMood);
  assert.equal(player.affectCurrent.tempoFactor, 1); // Slews smoothly, doesn't snap instantly.
  player.slewAffect(0.2);
  assert.ok(player.affectCurrent.tempoFactor > 1 && player.affectCurrent.tempoFactor < mod.tempoFactor);
  assert.equal(player.transport.score.name, initialScoreName);
  assert.equal(player.transport.genre, initialGenre);

  player.applyState({ playing: false });
});

test('bedtime plays the conversation’s own theme as a lullaby, then hands back its song', async () => {
  assert.deepEqual(lullabyFor({ phrase: 'velvet midnight rain', volume: 60 }),
    { phrase: 'velvet midnight rain', genre: LULLABY_GENRE, volume: 26, tempo: null, isLullaby: true, theme: 'velvet midnight rain' });
  assert.equal(lullabyFor({}).theme, null, 'with no conversation music it still has something to play');

  const ctx = makeFakeAudioContext();
  const badge = { hidden: true, textContent: '', classList: { toggle() {}, add() {}, remove() {} }, addEventListener() {} };
  const player = new StageWhimsyPlayer({
    badgeEl: badge,
    baseUrl: VENDOR_DIR,
    createContext: () => ctx,
    fetchImpl: async (url) => ({ ok: true, text: async () => fs.readFileSync(url, 'utf8') }),
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
    setTimeoutFn: () => 0,
    clearTimeoutFn: () => {},
  });
  player.applyState({ playing: true, phrase: 'velvet midnight rain', genre: 'neo_soul', volume: 35, dreamAutoScore: true });
  await new Promise(r => setTimeout(r, 40));
  const theme = player.transport.score.name;

  player.startLullaby();
  await new Promise(r => setTimeout(r, 40));
  assert.equal(player.transport.score.name, theme, 'same seed, same melody');
  assert.equal(player.transport.genre, LULLABY_GENRE, 'rearranged as a lullaby');
  assert.equal(badge.textContent, `☾ Lullaby: ${theme}`);
  player.slewAffect(1);
  assert.equal(player.affectCurrent.tempoFactor, LULLABY_MODULATION.tempoFactor, 'slower');
  assert.equal(player.affectCurrent.percDrive, 0, 'no drums');

  player.endLullaby();
  await new Promise(r => setTimeout(r, 40));
  assert.equal(player.transport.genre, 'neo_soul', 'his song comes back when he wakes');
  player.applyState({ playing: false });
});

test('the music plays wherever Steve is drawn: a resting stage pauses it and resumes when it wakes', async () => {
  const calls = [];
  const ctx = { state: 'running', suspend: async () => calls.push('suspend'), resume: async () => calls.push('resume') };
  const player = new StageWhimsyPlayer({ baseUrl: VENDOR_DIR, createContext: () => ctx, setIntervalFn: () => 1, clearIntervalFn: () => {}, setTimeoutFn: () => 0 });
  player.setResting(true);
  assert.deepEqual(calls, [], 'nothing to pause before the music has started');
  player.context = ctx;
  player.needsGesture = false;
  player.setResting(true);
  assert.deepEqual(calls, ['suspend']);
  ctx.state = 'suspended';
  await player.unlock();
  assert.deepEqual(calls, ['suspend'], 'a click on a resting stage does not wake its music');
  player.setResting(false);
  assert.deepEqual(calls, ['suspend', 'resume'], 'it picks up again when the cockpit hides its stage');
});

test('clicking the playing song’s name turns the music off; before sound is allowed it switches the music on', async () => {
  let stops = 0;
  const player = new StageWhimsyPlayer({ baseUrl: VENDOR_DIR, createContext: () => null, setIntervalFn: () => 1, clearIntervalFn: () => {}, setTimeoutFn: () => 0, onStop: () => { stops++; } });
  let unlocks = 0;
  player.unlock = async () => { unlocks++; };
  player.needsGesture = true;
  await player.clickBadge();
  assert.deepEqual([stops, unlocks], [0, 1], 'a click before sound is allowed unlocks the music');
  Object.assign(player, { needsGesture: false, transport: {}, bedState: { ...player.bedState, playing: true } });
  await player.clickBadge();
  assert.deepEqual([stops, unlocks], [1, 1], 'a click on the playing song stops it');
  player.dreamOverride = { title: 'a dream' };
  await player.clickBadge();
  assert.equal(stops, 1, 'a dream’s score is left alone');
});
