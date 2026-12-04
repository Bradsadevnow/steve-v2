import { AMUSED_CUES } from './amused-cues.mjs';
import { ANNOYED_CUES } from './annoyed-cues.mjs';
import { CONFUSED_CUES } from './confused-cues.mjs';
import { CURIOUS_CUES } from './curious-cues.mjs';
import { HAPPY_CUES } from './happy-cues.mjs';
import { NERVOUS_CUES } from './nervous-cues.mjs';
import { SAD_CUES } from './sad-cues.mjs';
import { SURPRISED_CUES } from './surprised-cues.mjs';

// Stable IDs are shared by performance, recall, and affect. The text labels can evolve.
export const REACTION_FAMILIES = [
  { id: 'happy', label: 'Happy', description: 'Something went well.', influence: { valence: 0.10 }, reactions: [
    ['pleased_you_agreed', 'Pleased you agreed', 'agreement'], ['relieved_it_worked', 'Relieved it worked', 'relief'],
  ] },
  { id: 'amused', label: 'Amused', description: 'Something landed as funny.', influence: { valence: 0.07, arousal: 0.04 }, reactions: [
    ['caught_off_guard', 'Caught off guard by a joke', 'unexpected joke'], ['holding_back_a_laugh', 'Holding back a laugh', 'stifled laugh'],
  ] },
  { id: 'excited', label: 'Excited', description: 'Ready to lean into what happens next.', influence: { valence: 0.09, arousal: 0.13 }, reactions: [
    ['stakes_raised', 'Delighted you raised the stakes', 'raised stakes'], ['eager_to_start', 'Eager to start', 'ready'],
  ] },
  { id: 'surprised', label: 'Surprised', description: 'An expectation just changed.', influence: { arousal: 0.10 }, reactions: [
    ['reversal', 'Caught by a reversal', 'twist'], ['bluff_called', 'Surprised you called his bluff', 'called bluff'],
  ] },
  { id: 'curious', label: 'Curious', description: 'Wants to know what follows or why.', influence: { arousal: 0.04 }, reactions: [
    ['unexplored_consequence', 'Spots an unexplored consequence', 'what happens next'], ['wants_your_reasoning', 'Wants to know your reasoning', 'why'],
  ] },
  { id: 'confused', label: 'Confused', description: 'A connection or rule is unclear.', influence: { arousal: 0.04 }, reactions: [
    ['missed_reference', 'Missed the reference', 'lost'], ['incompatible_claims', 'Heard two incompatible claims', 'contradiction'],
  ] },
  { id: 'annoyed', label: 'Annoyed', description: 'A small, specific friction is getting to him.', influence: { irritation: 0.10 }, reactions: [
    ['repeating_himself', 'Tired of repeating himself', 'repetition'], ['goalposts_moved', 'Annoyed you moved the goalposts', 'goalposts'],
  ] },
  { id: 'angry', label: 'Angry', description: 'Feels pushed past a line.', influence: { valence: -0.12, arousal: 0.09, irritation: 0.18 }, reactions: [
    ['unfairly_blamed', 'Feels unfairly blamed', 'blame'], ['line_crossed', 'Thinks you crossed a line', 'boundary'],
  ] },
  { id: 'nervous', label: 'Nervous', description: 'Anticipates the bit or situation going wrong.', influence: { valence: -0.04, arousal: 0.08 }, reactions: [
    ['bit_might_miss', 'Unsure the bit will land', 'uncertain'], ['overcommitted', 'Worried he overcommitted', 'in too deep'],
  ] },
  { id: 'sad', label: 'Sad', description: 'Feels a loss or disappointment.', influence: { valence: -0.12, arousal: -0.05 }, reactions: [
    ['bit_fell_flat', 'Disappointed the bit fell flat', 'disappointed'], ['left_out', 'Feels left out', 'excluded'],
  ] },
].map(family => ({ ...family, reactions: family.reactions.map(([id, label, alias]) => ({
  id: `${family.id}.${id}`, label, aliases: [alias],
})) }));

function cue(id, label, lane, durationMs, reactions, motion) {
  return { id, label, lane, regions: [lane], durationMs, reactions: reactions.split(' '), motion };
}

const CUES = [
  cue('small_smile', 'Small smile', 'face', 900, 'happy.pleased_you_agreed happy.relieved_it_worked', { expressions: { happy: 0.66 } }),
  cue('satisfied_nod', 'Satisfied nod', 'head', 650, 'happy.pleased_you_agreed curious.wants_your_reasoning', { bones: { head: [19, 0, 0], neck: [4, 0, 0] } }),
  cue('held_laugh', 'Held-back laugh', 'face', 1000, 'amused.holding_back_a_laugh amused.caught_off_guard', { expressions: { happy: 0.88 }, morphs: { Fcl_EYE_Close: 0.24 } }),
  cue('bright_eyes', 'Wide eyes', 'face', 750, 'excited.stakes_raised surprised.reversal surprised.bluff_called nervous.bit_might_miss', { expressions: { surprised: 0.74 }, morphs: { Fcl_BRW_Surprised: 0.32 } }),
  cue('side_eye', 'Side-eye', 'gaze', 1000, 'amused.caught_off_guard annoyed.goalposts_moved nervous.overcommitted', { gaze: [-0.75, 0.025] }),
  cue('lean_in', 'Lean in', 'torso', 1100, 'curious.unexplored_consequence curious.wants_your_reasoning excited.eager_to_start', { bones: { spine: [6, 0, 0], chest: [8, 0, 0] } }),
  cue('puzzled_tilt', 'Puzzled tilt', 'head', 950, 'confused.missed_reference confused.incompatible_claims', { bones: { head: [-5, 5, -18] } }),
  cue('palm_down', 'Palm-down beat', 'arms', 820, 'annoyed.repeating_himself angry.line_crossed', { bones: {
    rightUpperArm: [-32, -10, -18], rightLowerArm: [-12, 48, 8], rightHand: [8, 0, 12],
  } }),
  cue('open_palm', 'Open palm', 'arms', 980, 'happy.pleased_you_agreed curious.wants_your_reasoning confused.incompatible_claims excited.eager_to_start', { bones: {
    rightUpperArm: [-27, -8, -25], rightLowerArm: [4, 44, -8], rightHand: [-14, 0, -24],
  } }),
  cue('look_down', 'Look down', 'gaze', 1150, 'sad.bit_fell_flat sad.left_out nervous.overcommitted', { gaze: [0.04, -0.44] }),
  cue('furrow', 'Furrowed brow', 'face', 1000, 'angry.unfairly_blamed annoyed.goalposts_moved confused.incompatible_claims', { morphs: { Fcl_BRW_Angry: 0.7, Fcl_EYE_Angry: 0.3 } }),
  cue('shoulder_tense', 'Shoulder tension', 'torso', 1050, 'nervous.bit_might_miss nervous.overcommitted angry.unfairly_blamed sad.left_out', { bones: {
    leftShoulder: [0, 6, 8], rightShoulder: [0, -6, -8], chest: [5, 0, 0],
  } }),
  ...AMUSED_CUES,
  ...HAPPY_CUES,
  ...SURPRISED_CUES,
  ...CURIOUS_CUES,
  ...CONFUSED_CUES,
  ...ANNOYED_CUES,
  ...NERVOUS_CUES,
  ...SAD_CUES,
];

const cuesById = new Map(CUES.map(entry => [entry.id, entry]));

export function reactionCatalog() {
  return {
    families: REACTION_FAMILIES.map(family => ({ ...family, cueIds: cuesForReaction(family.id).map(({ id }) => id) })),
    cues: CUES.map(({ motion, tracks, ...entry }) => entry),
  };
}

export function cuesForReaction(reactionId, keywords = []) {
  const family = REACTION_FAMILIES.find(entry => entry.id === reactionId || entry.reactions.some(r => r.id === reactionId));
  if (!family) return [];
  const keywordsSet = new Set(keywords.map(word => word.toLowerCase().trim()).filter(Boolean));
  const scores = new Map(family.reactions.map(reaction => [reaction.id,
    (reaction.id === reactionId ? 4 : 0) + [reaction.label.toLowerCase(), ...reaction.aliases].filter(word => keywordsSet.has(word)).length,
  ]));
  return CUES.filter(entry => entry.reactions.some(id => scores.has(id)))
    .map(entry => ({ entry, score: Math.max(...entry.reactions.map(id => scores.get(id) || 0)) }))
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry);
}

export function scheduleCues(requested) {
  if (!Array.isArray(requested) || requested.length < 1 || requested.length > 6) {
    throw new Error('Choose between one and six cues.');
  }
  const laneEnds = new Map();
  const sequence = requested.map((request, index) => {
    const entry = cuesById.get(request?.id);
    const intensity = request?.intensity ?? entry?.intensity?.default ?? 0.7;
    const startMs = request?.startMs ?? 0;
    if (!entry || !Number.isFinite(intensity) || intensity < (entry.intensity?.min ?? 0.1) || intensity > (entry.intensity?.max ?? 1)
      || !Number.isInteger(startMs) || startMs < 0 || startMs > 5000) {
      throw new Error('Choose a known cue with a valid intensity and start time.');
    }
    return { ...entry, index, startMs, intensity };
  }).sort((a, b) => a.startMs - b.startMs || a.index - b.index);

  for (const entry of sequence) {
    entry.startMs = Math.max(entry.startMs, ...entry.regions.map(region => laneEnds.get(region) || 0));
    if (entry.startMs > 5000) throw new Error('Keep the start of each cue within five seconds.');
    for (const region of entry.regions) laneEnds.set(region, entry.startMs + entry.durationMs);
  }
  return sequence.sort((a, b) => a.startMs - b.startMs || a.index - b.index);
}
