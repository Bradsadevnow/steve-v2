// Steve's feelings: the six reaction families the appraisal picks from, and the helpers that read
// old saved names. Recall, memory and affect use these; nothing here is about a body.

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
