import { AMUSED_CUES } from './amused-cues.mjs';
import { ANNOYED_CUES } from './annoyed-cues.mjs';
import { CONFUSED_CUES } from './confused-cues.mjs';
import { CURIOUS_CUES } from './curious-cues.mjs';
import { HAPPY_CUES } from './happy-cues.mjs';
import { INDEPENDENT_CUES, MAX_HOLD_MS } from './independent-cues.mjs';
import { NERVOUS_CUES } from './nervous-cues.mjs';
import { SAD_CUES } from './sad-cues.mjs';
import { SURPRISED_CUES } from './surprised-cues.mjs';

// Stable IDs are shared by performance, recall, and affect. The text labels can evolve.
export const REACTION_FAMILIES = [
  { id: 'happy', label: 'Happy', description: 'Something went well.', influence: { joy: 0.12 }, reactions: [
    ['pleased_you_agreed', 'Pleased you agreed', 'agreement'], ['relieved_it_worked', 'Relieved it worked', 'relief'],
  ] },
  { id: 'amused', label: 'Amused', description: 'Something landed as funny.', influence: { joy: 0.10, excitement: 0.05 }, reactions: [
    ['caught_off_guard', 'Caught off guard by a joke', 'unexpected joke'], ['holding_back_a_laugh', 'Holding back a laugh', 'stifled laugh'],
  ] },
  { id: 'excited', label: 'Excited', description: 'Ready to lean into what happens next.', influence: { excitement: 0.14, joy: 0.08 }, reactions: [
    ['stakes_raised', 'Delighted you raised the stakes', 'raised stakes'], ['eager_to_start', 'Eager to start', 'ready'],
  ] },
  { id: 'surprised', label: 'Surprised', description: 'An expectation just changed.', influence: { excitement: 0.10, curiosity: 0.08 }, reactions: [
    ['reversal', 'Caught by a reversal', 'twist'], ['bluff_called', 'Surprised you called his bluff', 'called bluff'],
  ] },
  { id: 'curious', label: 'Curious', description: 'Wants to know what follows or why.', influence: { curiosity: 0.14, excitement: 0.04 }, reactions: [
    ['unexplored_consequence', 'Spots an unexplored consequence', 'what happens next'], ['wants_your_reasoning', 'Wants to know your reasoning', 'why'],
  ] },
  { id: 'confused', label: 'Confused', description: 'A connection or rule is unclear.', influence: { curiosity: 0.08, anxiety: 0.05 }, reactions: [
    ['missed_reference', 'Missed the reference', 'lost'], ['incompatible_claims', 'Heard two incompatible claims', 'contradiction'],
  ] },
  { id: 'annoyed', label: 'Annoyed', description: 'A small, specific friction is getting to him.', influence: { anger: 0.10, anxiety: 0.03 }, reactions: [
    ['repeating_himself', 'Tired of repeating himself', 'repetition'], ['goalposts_moved', 'Annoyed you moved the goalposts', 'goalposts'],
  ] },
  { id: 'angry', label: 'Angry', description: 'Feels pushed past a line.', influence: { anger: 0.18, excitement: 0.05 }, reactions: [
    ['unfairly_blamed', 'Feels unfairly blamed', 'blame'], ['line_crossed', 'Thinks you crossed a line', 'boundary'],
  ] },
  { id: 'nervous', label: 'Nervous', description: 'Anticipates the bit or situation going wrong.', influence: { anxiety: 0.14 }, reactions: [
    ['bit_might_miss', 'Unsure the bit will land', 'uncertain'], ['overcommitted', 'Worried he overcommitted', 'in too deep'],
  ] },
  { id: 'sad', label: 'Sad', description: 'Feels a loss or disappointment.', influence: { sadness: 0.14 }, reactions: [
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
  cue('satisfied_nod', 'Short nod', 'head', 650, 'happy.pleased_you_agreed curious.wants_your_reasoning', { bones: { head: [19, 0, 0], neck: [4, 0, 0] } }),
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
  cue('furrow', 'Brow furrow', 'face', 1000, 'angry.unfairly_blamed annoyed.goalposts_moved confused.incompatible_claims', { morphs: { Fcl_BRW_Angry: 0.7, Fcl_EYE_Angry: 0.3 } }),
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

// Older replays and Stream Deck buttons resolve against the original definitions.
// Offer one version of each movement in the catalog used for new selections.
const retiredCues = new Map([
  ['small_smile', 'pleased_smile'],
  ['held_laugh', 'suppressed_laugh'],
  ['bright_eyes', 'brow_pop'],
  ['side_eye', 'slow_side_eye'],
  ['lean_in', 'listening_lean'],
  ['puzzled_tilt', 'uncertain_tilt'],
  ['palm_down', 'impatient_beat'],
  ['open_palm', 'questioning_palm'],
  ['look_down', 'eyes_drop'],
  ['shoulder_tense', 'bracing_breath'],
  ['subtle_smirk', 'knowing_grin'],
  ['eager_lean', 'keen_interest'],
  ['little_recoil', 'startled_jolt'],
  ['wait_a_second', 'questioning_palm'],
  ['hands_up_surprise', 'backpedal'],
  ['inquisitive_tilt', 'uncertain_tilt'],
  ['go_on', 'questioning_palm'],
  ['tentative_nod', 'following_nods'],
  ['nervous_lip_press', 'tight_lipped'],
  ['fidgeting_glance', 'checking_the_room'],
]);

const cuesById = new Map([...CUES, ...INDEPENDENT_CUES].map(entry => [entry.id, entry]));
for (const [retiredId, keptId] of retiredCues) {
  const retired = cuesById.get(retiredId);
  const kept = cuesById.get(keptId);
  cuesById.set(keptId, { ...kept, reactions: [...new Set([...kept.reactions, ...retired.reactions])] });
}
const activeCues = CUES.filter(cue => !retiredCues.has(cue.id)).map(({ id }) => cuesById.get(id));
const stageCues = [...INDEPENDENT_CUES, ...activeCues];
// Room for 2–3 layered moves on each of three sentences.
export const MAX_PERFORMANCE_CUES = 9;
/** The latest sentence a gesture can name. Later ones land on the reply's last sentence anyway. */
export const MAX_CUE_SENTENCE = 20;
export const CUE_BODY_PARTS = [
  { id: 'head', label: 'Head' },
  { id: 'gaze', label: 'Eyes' },
  { id: 'face', label: 'Face' },
  { id: 'arms', label: 'Hands & arms' },
  { id: 'torso', label: 'Torso & shoulders' },
  { id: 'brows', label: 'Brows' },
].map(part => ({ ...part, cueIds: stageCues.filter(cue => cue.regions.includes(part.id)).map(cue => cue.id) }));

const AUTHORED_MOVES = [
  'double_take', 'pleased_smile', 'soft_frown', 'confused_squint', 'chuckle', 'failed_composure',
  'questioning_palm', 'confused_shrug', 'listening_lean', 'startled_jolt',
];

export function liveGestureCatalog() {
  return { cues: INDEPENDENT_CUES, bodyParts: CUE_BODY_PARTS, authored: AUTHORED_MOVES };
}

export function rehearsalGestureCatalog(variant) {
  const bodyParts = CUE_BODY_PARTS;
  if (variant === 'A') return { cues: activeCues, bodyParts };
  if (variant === 'B') return { cues: INDEPENDENT_CUES, bodyParts };
  if (variant === 'C') return { cues: [...activeCues, ...INDEPENDENT_CUES], bodyParts };
  throw new Error(`Unknown gesture rehearsal variant: ${variant}`);
}

export function reactionCatalog() {
  return {
    maxHoldMs: MAX_HOLD_MS,
    families: REACTION_FAMILIES.map(family => ({ ...family, cueIds: cuesForReaction(family.id).map(({ id }) => id) })),
    bodyParts: CUE_BODY_PARTS,
    cues: stageCues.map(({ motion, tracks, overlaps, ...entry }) => ({
      ...entry,
      ...(entry.regions.includes('face') && { occupiedRegions: [...entry.regions, 'brows'] }),
      ...(overlaps && { overlaps: overlaps.filter(id => !retiredCues.has(id)) }),
    })),
  };
}

export function cuesForReaction(reactionId, keywords = []) {
  const family = REACTION_FAMILIES.find(entry => entry.id === reactionId || entry.reactions.some(r => r.id === reactionId));
  if (!family) return [];
  const keywordsSet = new Set(keywords.map(word => word.toLowerCase().trim()).filter(Boolean));
  const scores = new Map(family.reactions.map(reaction => [reaction.id,
    (reaction.id === reactionId ? 4 : 0) + [reaction.label.toLowerCase(), ...reaction.aliases].filter(word => keywordsSet.has(word)).length,
  ]));
  return activeCues.filter(entry => entry.reactions.some(id => scores.has(id)))
    .map(entry => ({ entry, score: Math.max(...entry.reactions.map(id => scores.get(id) || 0)) }))
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry);
}

export function scheduleCues(requested) {
  if (!Array.isArray(requested) || requested.length < 1 || requested.length > MAX_PERFORMANCE_CUES) {
    throw new Error(`Choose between 1 and ${MAX_PERFORMANCE_CUES} cues.`);
  }
  const laneEnds = new Map();
  const sequence = requested.map((request, index) => {
    const entry = cuesById.get(request?.id);
    const intensity = request?.intensity ?? entry?.intensity?.default ?? 0.7;
    const startMs = request?.startMs ?? 0;
    const sentence = request?.sentence;
    if (!entry || !Number.isFinite(intensity) || intensity < (entry.intensity?.min ?? 0.1) || intensity > (entry.intensity?.max ?? 1)
      || !Number.isInteger(startMs) || startMs < 0 || startMs > 5000
      || (sentence !== undefined && (!Number.isInteger(sentence) || sentence < 1 || sentence > MAX_CUE_SENTENCE))) {
      throw new Error('Choose a known cue with a valid intensity and start time.');
    }
    // With a sentence, startMs counts from when that sentence starts.
    const cue = { ...entry, index, startMs, intensity, requestedStartMs: startMs,
      ...(sentence !== undefined && { sentence }),
      ...(['then', 'together'].includes(request.timing) && { timing: request.timing }) };
    if (request.holdMs === undefined) return cue;
    const { holdMs } = request;
    if (!entry.holdTiming || !Number.isInteger(holdMs) || holdMs < 0 || holdMs > MAX_HOLD_MS) {
      throw new Error(`Choose a supported hold of 0–${MAX_HOLD_MS} ms.`);
    }
    const { enterMs, exitMs } = entry.holdTiming;
    const durationMs = enterMs + holdMs + exitMs;
    const beats = [[0, 0], [enterMs / durationMs, 1]];
    if (holdMs) beats.push([(enterMs + holdMs) / durationMs, 1]);
    beats.push([1, 0]);
    return { ...cue, holdMs, durationMs, tracks: { [cue.lane]: { ...entry.tracks[cue.lane], beats } } };
  }).sort((a, b) => a.startMs - b.startMs || a.index - b.index);

  // Busy body parts push a move later only within its own sentence: each sentence starts its own clock.
  const lane = (entry, region) => `${entry.sentence ?? 0}:${region}`;
  for (const entry of sequence) {
    const regions = entry.regions.includes('face') ? [...entry.regions, 'brows'] : entry.regions;
    entry.startMs = Math.max(entry.startMs, ...regions.map(region => laneEnds.get(lane(entry, region)) || 0));
    // Record which busy body parts pushed this move later than Steve asked for.
    entry.waitedFor = entry.startMs > entry.requestedStartMs
      ? regions.filter(region => (laneEnds.get(lane(entry, region)) || 0) > entry.requestedStartMs) : [];
    if (entry.startMs > 5000) throw new Error('Keep the start of each cue within five seconds.');
    for (const region of regions) laneEnds.set(lane(entry, region), entry.startMs + entry.durationMs);
  }
  return sequence.sort((a, b) => (a.sentence ?? 0) - (b.sentence ?? 0) || a.startMs - b.startMs || a.index - b.index);
}

export function governedCues(requested, rehearsalIds) {
  if (requested === undefined) return { cues: [], rejected: [] };
  if (!Array.isArray(requested)) return { cues: [], rejected: ['Cue proposal must be a list.'] };
  const cues = [];
  const rejected = [];
  let scheduled = [];
  if (requested.length > MAX_PERFORMANCE_CUES) {
    rejected.push(`The stage supports up to ${MAX_PERFORMANCE_CUES} cues per sequence.`);
  }
  for (const item of requested.slice(0, MAX_PERFORMANCE_CUES)) {
    const id = item?.id;
    const available = !rehearsalIds || rehearsalIds.has(id);
    if (!available || !cuesById.has(id)) {
      rejected.push('Unknown cue ID.');
      continue;
    }
    try {
      if (item.timing !== undefined && !['then', 'together'].includes(item.timing)) {
        throw new Error('Choose a relative beat.');
      }
      // Steve times a gesture by the sentence it lands on and its beat. He never picks a start time.
      const sentence = item.sentence ?? 1;
      const before = scheduled.find(cue => cue.index === cues.length - 1);
      const previous = item.timing && before?.sentence === sentence ? before : null;
      const startMs = previous ? previous.startMs + (item.timing === 'then' ? previous.durationMs : 0) : 0;
      const cue = { id, intensity: item.intensity, startMs, sentence, ...(item.holdMs !== undefined && { holdMs: item.holdMs }),
        ...(item.timing && { timing: item.timing }) };
      scheduled = scheduleCues([...cues, cue]);
      cues.push(cue);
    } catch {
      rejected.push(`Invalid intensity, timing, sentence, or hold for ${id}.`);
    }
  }
  return { cues, rejected };
}
