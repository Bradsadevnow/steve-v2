// Stage Whimsy player: compiles deterministic, DMCA-safe generative bed music
// using the vendored Whimsy Machine core and plays it locally on /stage with
// smooth voice ducking and automatic Dream Theater scoring.
import { composeScore } from '../whimsy/score.mjs';
import { melodyFor } from '../whimsy/music.mjs';
import { composeBeat } from '../whimsy/malbolge.mjs';
import { composeBass } from '../whimsy/brainfuck.mjs';
import { composeHarmony } from '../whimsy/befunge.mjs';
import { composeChimes } from '../whimsy/fractran.mjs';
import { composeChant } from '../whimsy/shakespeare.mjs';
import { composeArrangement } from '../whimsy/intercal.mjs';
import { compileRulebooks } from '../whimsy/inform.mjs';
import { buildCreatureBook } from '../whimsy/creature-rulebook.mjs';
import {
  CREATURE_GENRE,
  compiledRulebooks,
  conductEnsemble,
  effectiveRhythmIndex,
  installCreatureBook,
  installRulebooks,
  rulebooksInstalled,
} from '../whimsy/conductor.mjs';
import { effectiveRhythmTemplate, stepUnitSeconds } from '../whimsy/tuning.mjs';
import {
  DRONE_SETTLE,
  DRONE_SWELL,
  SILENT_GAIN,
  buildEnsembleGraph,
  droneFrequencies,
} from '../whimsy/ensemble.mjs';
import {
  ensureParlorImpulseResponse,
  scheduleBassStep,
  scheduleBeatStep,
  scheduleChantStep,
  scheduleChimeStep,
  scheduleFungalBioStep,
  scheduleHarmonyStep,
  scheduleNote,
} from '../whimsy/schedulers.mjs';
import { feelingOf } from './feelings.js';

export const WHIMSY_GENRE_LABELS = Object.freeze({
  creature: 'Creature’s own rulebook',
  neo_soul: 'Neo-Soul Lo-Fi',
  silent_film_lydian: 'Silent-Film Lydian',
  bossa_nova_salon: 'Bossa Nova Salon',
  smoky_jazz: 'Smoky Parlor Jazz',
  victorian_tonnetz: 'Victorian Tonnetz',
  modal_drone: 'Mystic Drone',
  gamelan_pelog: 'Javanese Gamelan Pelog',
  vaudeville_waltz: 'Vaudeville Viennese Waltz',
  baroque_chorale: 'Baroque Chorale',
  renaissance_counterpoint: 'Palestrina Counterpoint',
  doowop_ballad: 'Doo-Wop Ballad',
  parlor_ragtime: 'Parlor Ragtime',
  blues_twelve_bar: '12-Bar Delta Blues',
  swing_ballroom: 'Swing-Era Ballroom',
  tango_habanera: 'Tango Habanera',
  andalusian_flamenco: 'Andalusian Flamenco',
  klezmer_freygish: 'Klezmer Freygish',
  sea_shanty: 'Sea Shanty & Hornpipe',
  sacred_harp: 'Sacred Harp Hymnody',
  gospel_shout: 'Gospel Shout',
  gothic_horror: 'Gothic Horror Organ',
  raw_chaos: 'Raw Esoteric Chaos',
});

const DREAM_GENRE_BY_REACTION = Object.freeze({
  joy: 'vaudeville_waltz',
  excitement: 'vaudeville_waltz',
  curiosity: 'gamelan_pelog',
  anxiety: 'gothic_horror',
  sadness: 'modal_drone',
  anger: 'tango_habanera',
});

const SPELL_FILES = [
  ['oracle', 'oracle.lol'],
  ['beat', 'beat.mal'],
  ['bass', 'bass.bf'],
  ['harmony', 'harmony.bfg'],
  ['piet', 'pad.piet'],
  ['fractran', 'chimes.frac'],
  ['chant', 'chant.spl'],
  ['conductor', 'conductor.i'],
  ['rulebooks', 'rulebooks.ni'],
];

const DUCK_RATIO = 0.28;
// How long the old song takes to fade under the new one when the conversation is renamed.
const CROSSFADE_SECONDS = 2.4;

export function dreamGenreForReaction(reaction) {
  const family = feelingOf(reaction);
  return DREAM_GENRE_BY_REACTION[family] || 'silent_film_lydian';
}

export function bedGainForVolume(volume, { ducked = false } = {}) {
  const v = Math.max(0, Math.min(100, Number(volume) || 0));
  if (v <= 0) return SILENT_GAIN;
  // Bed music sits gently below Steve's voice so dialogue stays intelligible.
  const base = Math.min(0.65, ((v / 100) ** 1.5) * 0.55);
  return Math.max(SILENT_GAIN, ducked ? base * DUCK_RATIO : base);
}

export function grooveTempoFor(scorePulse, overrideTempo = null) {
  const override = Number(overrideTempo);
  if (Number.isFinite(override) && override >= 36 && override <= 208) return Math.round(override);
  let bpm = Number(scorePulse) || 96;
  while (bpm < 68) bpm *= 2;
  while (bpm > 144) bpm *= 0.5;
  return Math.round(bpm);
}

const AFFECT_BASELINE_FALLBACK = Object.freeze({
  joy: 0.35,
  sadness: 0.05,
  anger: 0.02,
  anxiety: 0.08,
  excitement: 0.25,
  curiosity: 0.40,
});

function affectDelta(affect, base, key) {
  const b = Number(base?.[key]);
  const baseVal = Number.isFinite(b) ? b : AFFECT_BASELINE_FALLBACK[key];
  const raw = Number(affect?.[key]);
  const val = Number.isFinite(raw) ? raw : baseVal;
  return Math.max(-1, Math.min(1, val - baseVal));
}

// Read-only, bounded modulation derived from Steve's 6 persistent emotive parameters.
export function affectModulationFor(affect) {
  if (!affect || typeof affect !== 'object') {
    return { tempoFactor: 1, mutation: 0, consonanceStrictness: 8, gainFactor: 1, sparsity: 0, percDrive: 0, chimeLift: 0 };
  }
  const base = affect.baseline || AFFECT_BASELINE_FALLBACK;
  const joy = affectDelta(affect, base, 'joy');
  const sadness = affectDelta(affect, base, 'sadness');
  const anger = affectDelta(affect, base, 'anger');
  const anxiety = affectDelta(affect, base, 'anxiety');
  const excitement = affectDelta(affect, base, 'excitement');
  const curiosity = affectDelta(affect, base, 'curiosity');

  const tempoFactor = Math.max(0.76, Math.min(1.28, 1 + 0.24 * excitement - 0.18 * Math.max(0, sadness) + 0.08 * Math.max(0, curiosity) + 0.08 * Math.max(0, anxiety) - 0.04 * Math.max(0, anger)));
  const mutation = Math.max(0, Math.min(5, Math.max(0, anxiety) * 3.8 + Math.max(0, curiosity) * 2.0 + Math.max(0, anger) * 2.2));
  const consonanceStrictness = Math.max(3, Math.min(9, 8 - Math.max(0, anger) * 4.5 - Math.max(0, anxiety) * 3.2 + Math.max(0, joy) * 1.2));
  const gainFactor = Math.max(0.55, Math.min(1.25, 1 + 0.18 * joy + 0.10 * excitement - 0.35 * Math.max(0, sadness) + 0.12 * Math.max(0, anger)));
  const sparsity = Math.max(0, Math.min(1, sadness));
  const percDrive = Math.max(0, Math.min(1, anger));
  const chimeLift = Math.max(0, Math.min(1, Math.max(joy, curiosity)));
  return { tempoFactor, mutation, consonanceStrictness, gainFactor, sparsity, percDrive, chimeLift };
}

// Bedtime's closing theme (Brad, 2026-12-09): the conversation's own seed, so the melody is its theme, played as a
// lullaby: slower, sparse, no drums, sweet consonant harmony and lifted chimes. Fixed while he sleeps, whatever his mood.
export const LULLABY_GENRE = 'silent_film_lydian';
export const LULLABY_MODULATION = Object.freeze({
  tempoFactor: 0.68, mutation: 0, consonanceStrictness: 9, gainFactor: 0.82, sparsity: 0.62, percDrive: 0, chimeLift: 1,
});

/** The lullaby spec for a conversation's music: same phrase (same melody), lullaby arrangement. */
export function lullabyFor(bedState = {}) {
  const phrase = String(bedState.phrase || '').trim() || 'whimsy';
  const volume = Math.min(Number(bedState.volume ?? 35) || 26, 26);
  return { phrase, genre: LULLABY_GENRE, volume, tempo: null, isLullaby: true, theme: bedState.phrase ? phrase : null };
}

export async function loadWhimsySpells(baseUrl = '/whimsy', fetchImpl = globalThis.fetch) {
  const entries = await Promise.all(SPELL_FILES.map(async ([key, file]) => {
    const res = await fetchImpl(`${baseUrl}/${file}`);
    if (!res.ok) throw new Error(`Failed to load Whimsy spell ${file} (${res.status})`);
    return [key, await res.text()];
  }));
  return Object.fromEntries(entries);
}

export function compileWhimsySession(spells, { phrase, genre = 'neo_soul' } = {}) {
  if (!rulebooksInstalled()) {
    installRulebooks(compileRulebooks(spells.rulebooks));
  }
  const score = composeScore(spells.oracle, String(phrase || 'whimsy'));
  installCreatureBook(buildCreatureBook(score, compiledRulebooks()));

  const rawBeat = composeBeat(spells.beat, score, 0, 12);
  const rawBass = composeBass(spells.bass, score, 0, 12);
  const rawHarmony = composeHarmony(spells.harmony, score, 0, 12);
  const rawChimes = composeChimes(spells.piet, spells.fractran, score, 0, 12);
  const rawChant = composeChant(spells.chant, score, 0, 12);
  const arrangement = composeArrangement(spells.conductor, score, 12);
  const resolvedGenre = genre === CREATURE_GENRE ? CREATURE_GENRE : genre;

  const conductForPass = (harmonicPass = 0, { mutation = 0, consonanceStrictness = 8 } = {}) => conductEnsemble({
    score,
    melody: melodyFor(score, 12),
    beat: rawBeat,
    bass: rawBass,
    harmony: rawHarmony,
    chimes: rawChimes,
    chant: rawChant,
    mutation,
    genre: resolvedGenre,
    consonanceStrictness,
    customSpine: null,
    varied: true,
    harmonicPass,
    stepsCount: 12,
  });

  const initial = conductForPass(0);
  return {
    score,
    genre: resolvedGenre,
    rawBeat,
    arrangement,
    conducted: initial,
    conductForPass,
  };
}

export class StageWhimsyPlayer {
  constructor({
    badgeEl = null,
    baseUrl = '/whimsy',
    createContext = () => (typeof globalThis.AudioContext !== 'undefined' ? new globalThis.AudioContext() : null),
    fetchImpl = globalThis.fetch,
    setIntervalFn = (fn, ms) => globalThis.setInterval(fn, ms),
    clearIntervalFn = (id) => globalThis.clearInterval(id),
    setTimeoutFn = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeoutFn = (id) => globalThis.clearTimeout(id),
    onStop = null,
  } = {}) {
    this.badgeEl = badgeEl;
    this.onStop = onStop;
    this.baseUrl = baseUrl;
    this.createContext = createContext;
    this.fetchImpl = fetchImpl;
    this.setIntervalFn = setIntervalFn;
    this.clearIntervalFn = clearIntervalFn;
    this.setTimeoutFn = setTimeoutFn;
    this.clearTimeoutFn = clearTimeoutFn;

    this.context = null;
    this.spellsPromise = null;
    this.spells = null;
    this.transport = null;
    this.ducked = false;
    this.needsGesture = false;
    this.bedState = { playing: false, phrase: '', genre: 'neo_soul', volume: 35, tempo: null, dreamAutoScore: true };
    this.dreamOverride = null;
    this.activeSpec = null;
    this.compileToken = 0;
    this.affectTarget = affectModulationFor(null);
    this.affectCurrent = { ...this.affectTarget };

    // Clicking the playing song's name turns the music off (for everyone, through the server); before the browser
    // allows sound, the same click switches the music on.
    this.badgeEl?.addEventListener?.('click', () => { void this.clickBadge(); });
    this.renderBadge();
  }

  effectiveSpec() {
    if (this.dreamOverride) return this.dreamOverride;
    if (this.lullaby) return this.lullaby;
    if (this.bedState?.playing && this.bedState?.phrase) {
      return {
        phrase: this.bedState.phrase,
        genre: this.bedState.genre || 'neo_soul',
        volume: this.bedState.volume ?? 35,
        tempo: this.bedState.tempo ?? null,
        isDream: false,
      };
    }
    return null;
  }

  async unlock() {
    try {
      if (!this.context) {
        this.context = this.createContext();
      }
      // A resting stage keeps its music paused: the cockpit's stage is the one playing it.
      if (!this.resting && this.context?.state === 'suspended' && typeof this.context.resume === 'function') {
        await this.context.resume();
      }
      this.needsGesture = false;
      const spec = this.effectiveSpec();
      if (spec && !this.transport) {
        await this.syncPlayback(spec);
      } else {
        this.renderBadge();
      }
    } catch {
      this.needsGesture = true;
      this.renderBadge();
    }
  }

  /**
   * One stage plays the music at a time, like one renders at a time: while the cockpit shows the stage, this one
   * pauses its music, and picks up where it left off when it wakes.
   */
  setResting(resting) {
    this.resting = resting === true;
    if (!this.context) return;
    try {
      if (this.resting) void this.context.suspend?.();
      else if (!this.needsGesture) void this.context.resume?.();
    } catch { /* the next unlock tries again */ }
  }

  async clickBadge() {
    const playing = this.transport && !this.needsGesture && this.bedState.playing && !this.dreamOverride;
    if (playing && this.onStop) return this.onStop();
    return this.unlock();
  }

  applyState(whimsyState) {
    if (!whimsyState) return;
    this.bedState = { ...this.bedState, ...whimsyState };
    void this.syncPlayback(this.effectiveSpec());
  }

  startDream({ title, reaction } = {}) {
    if (this.bedState?.dreamAutoScore === false) return;
    const phrase = String(title || '').trim() || 'dream theater';
    const genre = dreamGenreForReaction(reaction);
    const volume = Math.min(Number(this.bedState?.volume ?? 35) || 32, 32);
    this.dreamOverride = { phrase, genre, volume, tempo: null, isDream: true };
    void this.syncPlayback(this.effectiveSpec());
  }

  /** Bedtime: the conversation's theme as a lullaby while Steve sleeps (a dream show still takes over if one plays). */
  startLullaby() {
    this.lullaby = lullabyFor(this.bedState);
    void this.syncPlayback(this.effectiveSpec());
  }

  endLullaby() {
    if (!this.lullaby) return;
    this.lullaby = null;
    void this.syncPlayback(this.effectiveSpec());
  }

  endDream() {
    if (!this.dreamOverride) return;
    this.dreamOverride = null;
    void this.syncPlayback(this.effectiveSpec());
  }

  setVoiceDucking(sounding) {
    const next = Boolean(sounding);
    if (this.ducked === next) return;
    this.ducked = next;
    this.updateGain();
    this.renderBadge();
  }

  setAffect(affect) {
    this.affectTarget = affectModulationFor(affect);
    this.updateGain();
  }

  slewAffect(alpha = 0.28) {
    const cur = this.affectCurrent;
    const target = this.lullaby && !this.dreamOverride ? LULLABY_MODULATION : this.affectTarget;
    for (const key of ['tempoFactor', 'mutation', 'consonanceStrictness', 'gainFactor', 'sparsity', 'percDrive', 'chimeLift']) {
      cur[key] += (target[key] - cur[key]) * alpha;
    }
  }

  updateGain() {
    if (!this.transport || !this.context) return;
    const spec = this.effectiveSpec();
    if (!spec) return;
    const target = Math.max(
      SILENT_GAIN,
      bedGainForVolume(spec.volume, { ducked: this.ducked }) * (this.affectCurrent?.gainFactor ?? 1),
    );
    const now = this.context.currentTime ?? 0;
    const tau = this.ducked ? 0.08 : 0.35;
    try {
      this.transport.output.gain.setTargetAtTime(target, now, tau);
    } catch {
      this.transport.output.gain.value = target;
    }
  }

  async syncPlayback(spec) {
    const token = ++this.compileToken;
    if (!spec) {
      this.stopTransport();
      this.activeSpec = null;
      this.needsGesture = false;
      this.renderBadge();
      return;
    }

    const samePiece = Boolean(
      this.transport
      && this.activeSpec
      && this.activeSpec.phrase === spec.phrase
      && this.activeSpec.genre === spec.genre,
    );
    const handoff = Boolean(this.transport && !samePiece && !spec.isDream && this.activeSpec && !this.activeSpec.isDream);
    this.activeSpec = { ...spec };

    if (samePiece) {
      this.transport.tempo = spec.tempo;
      this.updateGain();
      this.renderBadge();
      return;
    }

    if (!this.context) {
      try {
        this.context = this.createContext();
      } catch {
        this.needsGesture = true;
        this.renderBadge();
        return;
      }
    }
    if (!this.context) {
      this.needsGesture = true;
      this.renderBadge();
      return;
    }
    if (this.context.state === 'suspended') {
      try {
        await this.context.resume?.();
      } catch {
        // Browsers require a user gesture before audio resumes.
      }
    }
    if (this.context.state === 'suspended') {
      this.stopTransport();
      this.needsGesture = true;
      this.renderBadge();
      return;
    }
    this.needsGesture = false;

    if (!this.spells) {
      this.spellsPromise ??= loadWhimsySpells(this.baseUrl, this.fetchImpl);
      try {
        this.spells = await this.spellsPromise;
      } catch {
        this.spellsPromise = null;
        return;
      }
    }
    if (token !== this.compileToken) return;

    const compiled = compileWhimsySession(this.spells, spec);
    if (token !== this.compileToken) return;
    // A renamed conversation's new song eases in over the old one instead of cutting.
    if (handoff) this.stopTransport(CROSSFADE_SECONDS);
    this.startTransport(compiled, spec);
  }

  startTransport(compiled, spec) {
    this.stopTransport();
    const context = this.context;
    const now = (context.currentTime ?? 0) + 0.045;
    const { score, genre, rawBeat, arrangement } = compiled;
    let conducted = compiled.conducted;
    let harmonicPass = 0;

    const rhythmIndex = effectiveRhythmIndex(score, genre);
    const rhythm = effectiveRhythmTemplate(rhythmIndex, 12, false);
    const bpm = grooveTempoFor(score.pulse, spec.tempo);
    const unit = stepUnitSeconds(bpm, rhythm, false, 12);
    const outputGain = bedGainForVolume(spec.volume, { ducked: this.ducked });
    const impulseBuffer = typeof context.createConvolver === 'function'
      ? ensureParlorImpulseResponse(context, 1.6)
      : null;

    const graph = buildEnsembleGraph(context, score, {
      start: now,
      unit,
      fadeIn: true,
      outputGain,
      channels: {},
      meters: false,
      parlor: { reverb: 0.24, crackle: SILENT_GAIN },
      impulseBuffer,
      rhythmIndex,
    });

    const transport = {
      ...graph,
      score,
      genre,
      tempo: spec.tempo,
      melody: conducted.melody,
      step: 0,
      nextNoteTime: now,
      timer: null,
      cleanupTimers: new Set(),
      droneFreqs: null,
    };
    this.transport = transport;
    this.renderBadge();

    const stepDurAt = (step) => {
      const baseBpm = grooveTempoFor(score.pulse, transport.tempo);
      const modulatedBpm = Math.max(36, Math.min(208, baseBpm * (this.affectCurrent?.tempoFactor ?? 1)));
      const u = stepUnitSeconds(modulatedBpm, rhythm, false, 12);
      return u * rhythm[step % rhythm.length];
    };

    const scheduleAhead = () => {
      if (this.transport !== transport) return;
      this.slewAffect();
      this.updateGain();
      const horizon = (context.currentTime ?? 0) + 0.28;
      while (transport.nextNoteTime < horizon) {
        const currentStep = transport.step;
        const stepIndex = currentStep % 12;
        if (stepIndex % 4 === 0) {
          const nextPass = Math.floor(currentStep / 12) % 4;
          const nextMutation = Math.round(this.affectCurrent?.mutation ?? 0);
          const nextStrictness = Math.round(this.affectCurrent?.consonanceStrictness ?? 8);
          if (
            (stepIndex === 0 && nextPass !== harmonicPass)
            || nextMutation !== transport.lastMutation
            || nextStrictness !== transport.lastStrictness
          ) {
            harmonicPass = nextPass;
            transport.lastMutation = nextMutation;
            transport.lastStrictness = nextStrictness;
            conducted = compiled.conductForPass(harmonicPass, {
              mutation: nextMutation,
              consonanceStrictness: nextStrictness,
            });
            transport.melody = conducted.melody;
          }
        }
        const at = transport.nextNoteTime;
        const stepDuration = stepDurAt(currentStep);
        const soundingDuration = Math.max(0.06, stepDuration * Math.min(0.94, score.gate / 100));
        const mask = arrangement.channelMasks[stepIndex];
        const sparse = (this.affectCurrent?.sparsity ?? 0) > 0.35;
        const percDrive = (this.affectCurrent?.percDrive ?? 0) > 0.35;
        const chimeLift = (this.affectCurrent?.chimeLift ?? 0) > 0.35;

        if (!mask || mask.lead) scheduleNote(context, transport, score, currentStep, at, soundingDuration);
        if ((!mask || mask.beat || percDrive) && (!sparse || stepIndex % 4 === 0)) {
          scheduleBeatStep(context, transport, score, stepIndex, at, stepDuration, { currentBeat: rawBeat });
        }
        if (!mask || mask.bass) scheduleBassStep(context, transport, score, stepIndex, at, stepDuration, { currentBass: conducted.bass });
        if ((!mask || mask.harmony) && (!sparse || stepIndex % 2 === 0)) {
          scheduleHarmonyStep(context, transport, score, stepIndex, at, stepDuration, { currentHarmony: conducted.harmony });
        }
        if (((!mask || mask.chime) || (chimeLift && stepIndex % 3 === 0)) && !sparse && !percDrive) {
          scheduleChimeStep(context, transport, score, stepIndex, at, stepDuration, { currentChimes: conducted.chimes });
        }
        if ((!mask || mask.chant) && !sparse) scheduleChantStep(context, transport, score, stepIndex, at, stepDuration, { currentChant: conducted.chant });
        if (!mask || mask.fungal) scheduleFungalBioStep(context, transport, score, stepIndex, at, stepDuration, { stepsCount: 12 });

        // Shape tonic drones along the conducted spine.
        if (transport.droneEnvelopes && conducted.spine) {
          const chord = conducted.spine[stepIndex];
          const prevChord = conducted.spine[(stepIndex + 11) % 12];
          if (chord !== prevChord || currentStep % 3 === 0) {
            const chordRoot = chord && chord.quality !== 'raw' ? chord.root : 0;
            const freqs = droneFrequencies(score, chordRoot);
            transport.drones.forEach((d, i) => d.frequency?.setTargetAtTime?.(freqs[i], at, 0.06));
            const resting = mask && !mask.lead;
            for (const env of transport.droneEnvelopes) {
              env.gain?.setTargetAtTime?.(resting ? 0 : DRONE_SWELL, at, 0.05);
              if (!resting) env.gain?.setTargetAtTime?.(DRONE_SETTLE, at + 0.12, 0.25);
            }
          }
        }

        transport.nextNoteTime += stepDuration;
        transport.step += 1;
      }
    };

    scheduleAhead();
    transport.timer = this.setIntervalFn(scheduleAhead, 80);
  }

  /** Silence the playing piece: a quick fade by default, or a slow one (seconds) for a crossfade. */
  stopTransport(fadeSeconds = 0) {
    const transport = this.transport;
    if (!transport) return;
    this.transport = null;
    if (transport.timer !== null) this.clearIntervalFn(transport.timer);
    const now = this.context?.currentTime ?? 0;
    const timeConstant = fadeSeconds > 0 ? fadeSeconds / 4 : 0.04;
    try {
      transport.mix?.gain?.cancelScheduledValues?.(now);
      transport.mix?.gain?.setTargetAtTime?.(SILENT_GAIN, now, timeConstant);
      transport.output?.gain?.cancelScheduledValues?.(now);
      transport.output?.gain?.setTargetAtTime?.(SILENT_GAIN, now, timeConstant);
    } catch { /* ignore stub gain differences */ }
    for (const drone of transport.drones || []) {
      try { drone.stop?.(now + timeConstant * 4); } catch { /* already stopped */ }
    }
    const tid = this.setTimeoutFn(() => {
      for (const node of [transport.output, transport.compressor, transport.mix]) {
        try { node?.disconnect?.(); } catch { /* ignore */ }
      }
    }, Math.max(220, Math.round(timeConstant * 5000)));
    transport.cleanupTimers?.add?.(tid);
  }

  renderBadge() {
    if (!this.badgeEl) return;
    const spec = this.effectiveSpec();
    if (!spec) {
      this.badgeEl.hidden = true;
      this.badgeEl.textContent = '';
      this.badgeEl.classList?.remove?.('ducked');
      return;
    }
    this.badgeEl.hidden = false;
    if (this.needsGesture) {
      this.badgeEl.textContent = '♪ Enable Whimsy audio';
      this.badgeEl.classList?.remove?.('ducked');
      this.badgeEl.classList?.add?.('needs-gesture');
      return;
    }
    this.badgeEl.classList?.remove?.('needs-gesture');
    const name = this.transport?.score?.name || spec.phrase;
    const genreLabel = WHIMSY_GENRE_LABELS[spec.genre] || spec.genre;
    if (spec.isLullaby) {
      // Named for the conversation's theme, so the closing reads as its song.
      const theme = spec.theme ? this.transport?.score?.name || spec.theme : null;
      this.badgeEl.textContent = theme ? `☾ Lullaby: ${theme}` : '☾ Lullaby';
      this.badgeEl.classList?.toggle?.('ducked', this.ducked);
      return;
    }
    const prefix = spec.isDream ? '✦ Dream score' : '♪';
    this.badgeEl.textContent = `${prefix}: ${name} · ${genreLabel}`;
    this.badgeEl.classList?.toggle?.('ducked', this.ducked);
    if (!spec.isDream && this.onStop) this.badgeEl.title = 'Click to turn the music off';
  }
}
