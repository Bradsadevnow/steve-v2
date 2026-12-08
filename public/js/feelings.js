// Steve's six emotions, and the reaction family of the same name for each one. Every view shares
// these names, colours and glyphs, so a feeling looks the same in Chat, NerdStats, Memory and onstage.

export const FEELINGS = ['joy', 'excitement', 'curiosity', 'anger', 'anxiety', 'sadness'];

export const EMOTION_COLORS = {
  joy: ['#ffd166', '#ffb347'],
  sadness: ['#72b5ff', '#5a8dee'],
  anger: ['#ff5c7c', '#e63956'],
  anxiety: ['#c77dff', '#9d4edd'],
  excitement: ['#ff74c8', '#ff4fa7'],
  curiosity: ['#4ee6c9', '#2ec4b6'],
};

// Steve's resting mood. Keep in step with AFFECT_BASELINE in server/affect.mjs.
export const RESTING_MOOD = { joy: 0.35, sadness: 0.05, anger: 0.02, anxiety: 0.08, excitement: 0.25, curiosity: 0.40 };

/** The emotions a mood lifted clearly above resting (by 0.1 or more), strongest first, at most two. */
export function liftedFeelings(mood) {
  if (!mood || typeof mood !== 'object') return [];
  return FEELINGS.map(key => [key, Number(mood[key]) - RESTING_MOOD[key]])
    .filter(([, rise]) => Number.isFinite(rise) && rise >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([key]) => key);
}

export const FEELING_LABELS = {
  joy: 'Joy', excitement: 'Excitement', curiosity: 'Curiosity', anger: 'Anger', anxiety: 'Anxiety', sadness: 'Sadness',
};

// Turns saved before the regroup name the old ten reaction families.
const LEGACY = {
  happy: 'joy', amused: 'joy', excited: 'excitement', surprised: 'excitement', curious: 'curiosity',
  confused: 'curiosity', annoyed: 'anger', angry: 'anger', nervous: 'anxiety', sad: 'sadness',
};

/** The feeling family behind a reaction id like "curiosity" or "curiosity.unexplored_consequence" (old names too). */
export function feelingOf(reaction) {
  const family = String(reaction || '').split('.')[0].trim().toLowerCase();
  return LEGACY[family] || family;
}

/** "Joy", for a reaction id old or new; the id itself when it isn't a feeling. */
export function feelingLabel(reaction) {
  const family = feelingOf(reaction);
  return FEELING_LABELS[family] || family.charAt(0).toUpperCase() + family.slice(1);
}
