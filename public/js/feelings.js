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
