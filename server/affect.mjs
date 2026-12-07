import { getLatestAffectState, recordAffectEvent } from './memory.mjs';

export const EMOTION_KEYS = Object.freeze([
  'joy',
  'sadness',
  'anger',
  'anxiety',
  'excitement',
  'curiosity',
]);

export const AFFECT_BASELINE = Object.freeze({
  joy: 0.35,
  sadness: 0.05,
  anger: 0.02,
  anxiety: 0.08,
  excitement: 0.25,
  curiosity: 0.40,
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

function zeroDelta() {
  return Object.fromEntries(EMOTION_KEYS.map(key => [key, 0]));
}

export function normalizeAffectState(raw) {
  const next = {};
  for (const key of EMOTION_KEYS) {
    next[key] = round2(clamp(finiteNum(raw?.[key], BASELINE[key]), 0, 1));
  }
  return next;
}

export function initAffect() {
  const saved = getLatestAffectState();
  affectState = (saved && typeof saved === 'object') ? normalizeAffectState(saved) : { ...BASELINE };
  return getAffectState();
}

export function getAffectState() {
  return { ...affectState };
}

export function applyAffectShift(rawDelta = {}, cause = 'interaction_modulation', lineage = {}) {
  const decayRate = 0.18;
  const delta = {};
  const nextState = {};
  let anyShift = false;

  for (const key of EMOTION_KEYS) {
    const cur = finiteNum(affectState[key], BASELINE[key]);
    const decayed = cur + (BASELINE[key] - cur) * decayRate;
    const d = round2(clamp(finiteNum(rawDelta?.[key], 0), -0.35, 0.35));
    if (d !== 0) anyShift = true;
    delta[key] = d;
    nextState[key] = round2(clamp(decayed + d, 0, 1));
  }

  affectState = nextState;

  recordAffectEvent({
    kind: anyShift ? 'signal.shift' : 'signal.decay',
    cause,
    delta,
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
    delta: zeroDelta(),
    resultingState: affectState,
    ...lineage,
  });
  return getAffectState();
}

export function getAffectMoodLabel() {
  if (affectState.anger >= 0.55) return 'irritated';
  if (affectState.anxiety >= 0.55) return 'anxious';
  if (affectState.sadness >= 0.55) return 'down';
  if (affectState.joy >= 0.55 && affectState.excitement >= 0.55) return 'hyped';
  if (affectState.curiosity >= 0.65 && affectState.joy >= 0.4) return 'intrigued';
  if (affectState.joy >= 0.5) return 'warm';
  return 'steady';
}

export function emotionSimilarity(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  let hasAny = false;
  for (const key of EMOTION_KEYS) {
    if (a[key] === undefined || b[key] === undefined) continue;
    const va = clamp(finiteNum(a[key], 0), 0, 1);
    const vb = clamp(finiteNum(b[key], 0), 0, 1);
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
    hasAny = true;
  }
  if (!hasAny || normA === 0 || normB === 0) return 0;
  return clamp(dot / Math.sqrt(normA * normB), 0, 1);
}
