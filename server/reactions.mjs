import { ANGER_CUES } from './anger-cues.mjs';
import { ANXIETY_CUES } from './anxiety-cues.mjs';
import { CURIOSITY_CUES } from './curiosity-cues.mjs';
import { EXCITEMENT_CUES } from './excitement-cues.mjs';
import { INDEPENDENT_CUES, MAX_HOLD_MS } from './independent-cues.mjs';
import { JOY_CUES } from './joy-cues.mjs';
import { SADNESS_CUES } from './sadness-cues.mjs';

// One reaction family per emotion: the family id is the emotion it mainly moves.
// Stable IDs are shared by performance, recall, and affect. The text labels can evolve.
export const REACTION_FAMILIES = [
  { id: 'joy', label: 'Joy', description: 'Something went well or landed as funny.', influence: { joy: 0.12, excitement: 0.03 }, reactions: [
    ['pleased_you_agreed', 'Pleased you agreed', 'agreement'], ['relieved_it_worked', 'Relieved it worked', 'relief'],
    ['caught_off_guard', 'Caught off guard by a joke', 'unexpected joke'], ['holding_back_a_laugh', 'Holding back a laugh', 'stifled laugh'],
  ] },
  { id: 'excitement', label: 'Excitement', description: 'Something raised the energy or flipped an expectation.', influence: { excitement: 0.13, joy: 0.04 }, reactions: [
    ['stakes_raised', 'Delighted you raised the stakes', 'raised stakes'], ['eager_to_start', 'Eager to start', 'ready'],
    ['reversal', 'Caught by a reversal', 'twist'], ['bluff_called', 'Surprised you called his bluff', 'called bluff'],
  ] },
  { id: 'curiosity', label: 'Curiosity', description: 'Wants to know what follows, why, or how it fits.', influence: { curiosity: 0.13, excitement: 0.02 }, reactions: [
    ['unexplored_consequence', 'Spots an unexplored consequence', 'what happens next'], ['wants_your_reasoning', 'Wants to know your reasoning', 'why'],
    ['missed_reference', 'Missed the reference', 'lost'], ['incompatible_claims', 'Heard two incompatible claims', 'contradiction'],
  ] },
  { id: 'anger', label: 'Anger', description: 'A friction or unfairness is getting to him.', influence: { anger: 0.13 }, reactions: [
    ['repeating_himself', 'Tired of repeating himself', 'repetition'], ['goalposts_moved', 'Annoyed you moved the goalposts', 'goalposts'],
    ['unfairly_blamed', 'Feels unfairly blamed', 'blame'], ['line_crossed', 'Thinks you crossed a line', 'boundary'],
  ] },
  { id: 'anxiety', label: 'Anxiety', description: 'Anticipates the bit or situation going wrong.', influence: { anxiety: 0.13 }, reactions: [
    ['bit_might_miss', 'Unsure the bit will land', 'uncertain'], ['overcommitted', 'Worried he overcommitted', 'in too deep'],
  ] },
  { id: 'sadness', label: 'Sadness', description: 'Feels a loss or disappointment.', influence: { sadness: 0.13 }, reactions: [
    ['bit_fell_flat', 'Disappointed the bit fell flat', 'disappointed'], ['left_out', 'Feels left out', 'excluded'],
  ] },
].map(family => ({ ...family, reactions: family.reactions.map(([id, label, alias]) => ({
  id: `${family.id}.${id}`, label, aliases: [alias],
})) }));

// Turns and memories saved before the regroup carry the old ten family names. Read them through this
// map so they land in the emotion family they now belong to; Steve's saved data is never rewritten.
export const LEGACY_REACTION_FAMILIES = Object.freeze({
  happy: 'joy', amused: 'joy', excited: 'excitement', surprised: 'excitement', curious: 'curiosity',
  confused: 'curiosity', annoyed: 'anger', angry: 'anger', nervous: 'anxiety', sad: 'sadness',
});

/** Today's id for a family or sub-reaction id, old or new ("amused.caught_off_guard" → "joy.caught_off_guard"). */
export function currentReactionId(id) {
  if (typeof id !== 'string' || !id) return id;
  const [family, ...rest] = id.split('.');
  const current = LEGACY_REACTION_FAMILIES[family];
  return current ? [current, ...rest].join('.') : id;
}

const REACTION_KEY = /^(reaction|primaryReaction|secondaryReaction|primary_reaction|secondary_reaction|trace_reaction|reactions)$/u;
/** JSON.parse for saved turns and events: old reaction names come back as today's ids. */
export function parseWithCurrentReactions(text) {
  return JSON.parse(text, (key, value) => {
    if (!REACTION_KEY.test(key)) return value;
    if (Array.isArray(value)) return value.map(currentReactionId);
    return currentReactionId(value);
  });
}

/** The emotion family for any reaction id, old or new; null when it isn't one. */
export function reactionFamilyOf(id) {
  const family = currentReactionId(id)?.split?.('.')[0];
  return REACTION_FAMILIES.some(entry => entry.id === family) ? family : null;
}

function cue(id, label, lane, durationMs, reactions, motion) {
  return { id, label, lane, regions: [lane], durationMs, reactions: reactions.split(' '), motion };
}

// The stage eases between beats with smoothstep; the server needs the same curve to find a move's peak.
function beatAt(beats, progress) {
  for (let index = 1; index < beats.length; index++) {
    const [end, to] = beats[index];
    if (progress > end) continue;
    const [start, from] = beats[index - 1];
    const t = end === start ? 1 : (progress - start) / (end - start);
    return from + (to - from) * (t * t * (3 - 2 * t));
  }
  return 0;
}

// A track that swings back and forth (a nod, a laugh bounce, a shake) can't freeze at one peak.
function swings(beats) {
  if (beats.some(([, weight]) => weight < 0)) return true;
  let turns = 0;
  let direction = 0;
  for (let index = 1; index < beats.length; index++) {
    const step = Math.sign(beats[index][1] - beats[index - 1][1]);
    if (step && direction && step !== direction) turns++;
    if (step) direction = step;
  }
  return turns > 1;
}

/** Any move that settles into one peak can hold there: the hold stretches every track at that moment. */
function withHold(entry) {
  if (entry.holdTiming || !entry.tracks) return entry;
  const tracks = Object.values(entry.tracks).filter(track => track.beats);
  if (!tracks.length || tracks.some(track => swings(track.beats))) return entry;
  const times = [...new Set(tracks.flatMap(track => track.beats.map(([time]) => time)))].filter(time => time > 0 && time < 1).sort((a, b) => a - b);
  let peak = null;
  let strongest = 0;
  for (const time of times) {
    const weight = tracks.reduce((sum, track) => sum + Math.abs(beatAt(track.beats, time)), 0);
    if (weight > strongest + 1e-9) [peak, strongest] = [time, weight];
  }
  if (peak === null) return entry;
  const enterMs = Math.round(entry.durationMs * peak);
  return { ...entry, holdTiming: { enterMs, exitMs: entry.durationMs - enterMs, peak } };
}

function heldTracks(entry, holdMs) {
  const { durationMs } = entry;
  const total = durationMs + holdMs;
  const { peak } = entry.holdTiming;
  return Object.fromEntries(Object.entries(entry.tracks).map(([region, track]) => {
    if (!track.beats || !holdMs) return [region, track];
    const at = beatAt(track.beats, peak);
    return [region, { ...track, beats: [
      ...track.beats.filter(([time]) => time < peak).map(([time, weight]) => [time * durationMs / total, weight]),
      [peak * durationMs / total, at], [(peak * durationMs + holdMs) / total, at],
      ...track.beats.filter(([time]) => time > peak).map(([time, weight]) => [(time * durationMs + holdMs) / total, weight]),
    ] }];
  }));
}

const CUES = [
  cue('small_smile', 'Small smile', 'face', 900, 'joy.pleased_you_agreed joy.relieved_it_worked', { expressions: { happy: 0.66 } }),
  cue('satisfied_nod', 'Short nod', 'head', 650, 'joy.pleased_you_agreed curiosity.wants_your_reasoning', { bones: { head: [19, 0, 0], neck: [4, 0, 0] } }),
  cue('held_laugh', 'Held-back laugh', 'face', 1000, 'joy.holding_back_a_laugh joy.caught_off_guard', { expressions: { happy: 0.88 }, morphs: { Fcl_EYE_Close: 0.24 } }),
  cue('bright_eyes', 'Wide eyes', 'face', 750, 'excitement.stakes_raised excitement.reversal excitement.bluff_called anxiety.bit_might_miss', { expressions: { surprised: 0.74 }, morphs: { Fcl_BRW_Surprised: 0.32 } }),
  cue('side_eye', 'Side-eye', 'gaze', 1000, 'joy.caught_off_guard anger.goalposts_moved anxiety.overcommitted', { gaze: [-0.75, 0.025] }),
  cue('lean_in', 'Lean in', 'torso', 1100, 'curiosity.unexplored_consequence curiosity.wants_your_reasoning excitement.eager_to_start', { bones: { spine: [6, 0, 0], chest: [8, 0, 0] } }),
  cue('puzzled_tilt', 'Puzzled tilt', 'head', 950, 'curiosity.missed_reference curiosity.incompatible_claims', { bones: { head: [-5, 5, -18] } }),
  cue('palm_down', 'Palm-down beat', 'arms', 820, 'anger.repeating_himself anger.line_crossed', { bones: {
    rightUpperArm: [-32, -10, -18], rightLowerArm: [-12, 48, 8], rightHand: [8, 0, 12],
  } }),
  cue('open_palm', 'Open palm', 'arms', 980, 'joy.pleased_you_agreed curiosity.wants_your_reasoning curiosity.incompatible_claims excitement.eager_to_start', { bones: {
    rightUpperArm: [-27, -8, -25], rightLowerArm: [4, 44, -8], rightHand: [-14, 0, -24],
  } }),
  cue('look_down', 'Look down', 'gaze', 1150, 'sadness.bit_fell_flat sadness.left_out anxiety.overcommitted', { gaze: [0.04, -0.44] }),
  cue('furrow', 'Brow furrow', 'face', 1000, 'anger.unfairly_blamed anger.goalposts_moved curiosity.incompatible_claims', { morphs: { Fcl_BRW_Angry: 0.7, Fcl_EYE_Angry: 0.3 } }),
  cue('shoulder_tense', 'Shoulder tension', 'torso', 1050, 'anxiety.bit_might_miss anxiety.overcommitted anger.unfairly_blamed sadness.left_out', { bones: {
    leftShoulder: [0, 6, 8], rightShoulder: [0, -6, -8], chest: [5, 0, 0],
  } }),
  ...JOY_CUES,
  ...EXCITEMENT_CUES,
  ...CURIOSITY_CUES,
  ...ANGER_CUES,
  ...ANXIETY_CUES,
  ...SADNESS_CUES,
].map(withHold);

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
// Generous on purpose: room for 3–4 layered moves on every sentence of a long reply.
export const MAX_PERFORMANCE_CUES = 60;
/** The latest sentence a gesture can name. Later ones land on the reply's last sentence anyway. */
export const MAX_CUE_SENTENCE = 40;
/** How late in its sentence a move can start, after chained and held moves push it along. */
export const MAX_CUE_START_MS = 20000;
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

/** Steve's live menu: body-part moves, the authored beats, and the whole-expression moves of the feelings named. */
export function liveGestureCatalog(reactions = []) {
  const shown = new Set([...INDEPENDENT_CUES.map(({ id }) => id), ...AUTHORED_MOVES]);
  const feelings = [...new Set(reactions.map(reactionFamilyOf).filter(Boolean))].map(id => {
    const cueIds = cuesForReaction(id).map(entry => entry.id).filter(cueId => !shown.has(cueId));
    cueIds.forEach(cueId => shown.add(cueId));
    return { id, cueIds };
  }).filter(feeling => feeling.cueIds.length);
  return { cues: INDEPENDENT_CUES, bodyParts: CUE_BODY_PARTS, authored: AUTHORED_MOVES, feelings };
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

export function cuesForReaction(requestedId, keywords = []) {
  const reactionId = currentReactionId(requestedId);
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
      || !Number.isInteger(startMs) || startMs < 0 || startMs > MAX_CUE_START_MS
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
    if (!entry.independent) return { ...cue, holdMs, durationMs, tracks: heldTracks(entry, holdMs) };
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
    if (entry.startMs > MAX_CUE_START_MS) throw new Error(`Keep the start of each cue within ${MAX_CUE_START_MS / 1000} seconds.`);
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
      // A hold the move can't do is dropped, and a long one is trimmed, rather than losing the move.
      const holdMs = cuesById.get(id).holdTiming && Number.isFinite(item.holdMs)
        ? Math.min(MAX_HOLD_MS, Math.max(0, Math.round(item.holdMs))) : undefined;
      const cue = { id, intensity: item.intensity, startMs, sentence, ...(holdMs !== undefined && { holdMs }),
        ...(item.timing && { timing: item.timing }) };
      scheduled = scheduleCues([...cues, cue]);
      cues.push(cue);
    } catch {
      rejected.push(`Invalid intensity, timing, sentence, or hold for ${id}.`);
    }
  }
  return { cues, rejected };
}
