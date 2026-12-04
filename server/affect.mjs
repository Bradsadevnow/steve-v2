import { getLatestAffectState, recordAffectEvent } from './memory.mjs';

export const AFFECT_BASELINE = Object.freeze({
  valence: 0.25,
  arousal: 0.35,
  irritation: 0.05,
});
const BASELINE = AFFECT_BASELINE;

let affectState = { ...BASELINE };

function finiteNum(v, fallback = 0) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

export function initAffect() {
  const saved = getLatestAffectState();
  if (saved && typeof saved === 'object') {
    affectState = {
      valence: clamp(finiteNum(saved.valence, BASELINE.valence), -1, 1),
      arousal: clamp(finiteNum(saved.arousal, BASELINE.arousal), 0, 1),
      irritation: clamp(finiteNum(saved.irritation, BASELINE.irritation), 0, 1),
    };
  } else {
    affectState = { ...BASELINE };
  }
  return getAffectState();
}

export function getAffectState() {
  return { ...affectState };
}

export function applyAffectShift(rawDelta = {}, cause = 'interaction_modulation', lineage = {}) {
  const decayRate = 0.18;
  // Recover defensively if in-memory state was ever corrupted externally
  const curValence = finiteNum(affectState.valence, BASELINE.valence);
  const curArousal = finiteNum(affectState.arousal, BASELINE.arousal);
  const curIrritation = finiteNum(affectState.irritation, BASELINE.irritation);

  // Inertial decay back toward baseline before applying new shift
  const decayed = {
    valence: curValence + (BASELINE.valence - curValence) * decayRate,
    arousal: curArousal + (BASELINE.arousal - curArousal) * decayRate,
    irritation: curIrritation + (BASELINE.irritation - curIrritation) * decayRate,
  };

  const dv = clamp(finiteNum(rawDelta?.valence, 0), -0.35, 0.35);
  const da = clamp(finiteNum(rawDelta?.arousal, 0), -0.35, 0.35);
  const di = clamp(finiteNum(rawDelta?.irritation, 0), -0.35, 0.35);

  affectState = {
    valence: round2(clamp(decayed.valence + dv, -1, 1)),
    arousal: round2(clamp(decayed.arousal + da, 0, 1)),
    irritation: round2(clamp(decayed.irritation + di, 0, 1)),
  };

  recordAffectEvent({
    kind: dv === 0 && da === 0 && di === 0 ? 'signal.decay' : 'signal.shift',
    cause,
    delta: { valence: dv, arousal: da, irritation: di },
    resultingState: affectState,
    ...lineage,
  });

  return getAffectState();
}

export function resetAffectOnSleep(lineage = {}) {
  affectState = { ...BASELINE };
  recordAffectEvent({
    kind: 'signal.decay',
    cause: 'sleep_consolidation_reset',
    delta: { valence: 0, arousal: 0, irritation: 0 },
    resultingState: affectState,
    ...lineage,
  });
  return getAffectState();
}

export function getAffectMoodLabel() {
  if (affectState.irritation >= 0.55) return 'irritated';
  if (affectState.valence >= 0.55 && affectState.arousal >= 0.65) return 'hyped';
  if (affectState.valence >= 0.4) return 'warm';
  if (affectState.valence <= -0.35) return 'stressed';
  return 'steady';
}
