// These are performer directions, with the expected cue kept out of the prompt.
const moves = {
  nod: ['satisfied_nod', 'give one short nod', 'a single quick dip of the chin'],
  shake: ['firm_no', 'shake your head firmly with a glare', 'a firm left-right no with your head and a glare'],
  tilt: ['uncertain_tilt', 'tip your head and lift your eyebrows', 'a sideways head tilt with raised brows'],
  doubleTake: ['double_take', 'give me a double take', 'glance away and snap back in surprise'],
  up: ['quick_look_up', 'look up sharply', 'send your eyes up quickly and let your chin follow'],
  down: ['eyes_drop', 'drop your eyes and chin briefly', 'let your gaze fall toward the floor with your head following'],
  sideEye: ['slow_side_eye', 'give me a slow side-eye with a glare', 'cut your eyes sideways and give me the stink-eye'],
  leftRight: ['looking_between', 'look from one side to the other like you’re confused', 'look back and forth between two conflicting answers'],
  lookAway: ['here_we_go_again', 'look up and away with your lips pressed', 'raise your chin, look off to the side, and purse your lips'],
  smile: ['pleased_smile', 'give me a small warm smile', 'just smile like you’re pleased with how that went'],
  smirk: ['knowing_grin', 'tilt your head and give a one-sided smirk', 'hold a crooked grin as your head tilts'],
  browPop: ['brow_pop', 'pop your brows up in quick surprise', 'a brief surprised look with wide eyes and raised brows'],
  squint: ['confused_squint', 'squint and frown', 'narrow your eyes like that made no sense and frown'],
  blink: ['processing_blink', 'blink twice and dip your chin', 'a quick double blink with a little head dip'],
  chuckle: ['chuckle', 'give a short chuckle', 'let out a little laugh with a couple of shoulder bounces'],
  stifle: ['suppressed_laugh', 'stifle a laugh', 'try to hold in a laugh so it only leaks through your shoulders'],
  palmUp: ['questioning_palm', 'turn one palm up as if asking what I mean', 'raise one palm and tilt your head to question me'],
  palmDown: ['impatient_beat', 'give two short palm-down beats', 'press one hand down twice to punctuate the point'],
  shrug: ['confused_shrug', 'shrug with both hands spread', 'lift both shoulders and open your hands like you have no answer'],
  armsWide: ['open_celebration', 'spread both arms wide while smiling', 'throw both arms out in a big, happy gesture'],
  fistPump: ['small_win', 'give one quick one-arm victory pump', 'make a small celebratory pump with just one arm'],
  lean: ['listening_lean', 'lean forward and hold as if listening', 'bring your chest forward and stay there for a beat'],
  recoil: ['startled_jolt', 'jolt back in surprise', 'recoil sharply through your shoulders and chest'],
  sigh: ['quiet_sigh', 'sigh and let your shoulders drop', 'let out a small breath and drop both shoulders'],
  slump: ['heavy_slump', 'drop into a heavy slump', 'let your head, chest, and shoulders all sink together'],
};

const chainPairs = [
  ['up', 'browPop'], ['smile', 'nod'], ['down', 'chuckle'], ['stifle', 'up'], ['nod', 'sigh'],
  ['squint', 'lean'], ['palmDown', 'browPop'], ['sigh', 'palmDown'], ['browPop', 'down'], ['lean', 'smile'],
  ['chuckle', 'nod'], ['up', 'armsWide'], ['fistPump', 'down'],
  ['doubleTake', 'sideEye'], ['nod', 'shake'], ['smirk', 'palmUp'], ['shrug', 'lean'], ['sideEye', 'squint'],
  ['blink', 'palmDown'], ['recoil', 'slump'], ['tilt', 'smile'], ['lookAway', 'leftRight'], ['sigh', 'stifle'],
  ['palmUp', 'fistPump'], ['armsWide', 'shrug'],
];

const singles = Object.entries(moves).flatMap(([name, [id, direct, natural]]) => [
  { id: `single-${name}-direct`, kind: 'single', expected: [id], prompt: `Quick stage rehearsal: ${direct}. Just one movement and a short line.` },
  { id: `single-${name}-natural`, kind: 'single', expected: [id], prompt: `For this bit, I want to see ${natural}. Keep the reply short.` },
]);
const chains = chainPairs.flatMap(([first, second]) => {
  const [firstId, firstDirect, firstNatural] = moves[first];
  const [secondId, secondDirect, secondNatural] = moves[second];
  return [
    { id: `chain-${first}-${second}-direct`, kind: 'chain', expected: [firstId, secondId],
      prompt: `Two stage beats: ${firstDirect}, then ${secondDirect} after the first movement finishes. One short line.` },
    { id: `chain-${first}-${second}-natural`, kind: 'chain', expected: [firstId, secondId],
      prompt: `For the bit, start with ${firstNatural}. Let that finish before ${secondNatural}. Keep the reply short.` },
  ];
});

// Alternate singles and chains so an interruption still leaves a mixed sample.
export const gestureMatrix = singles.flatMap((single, index) => [single, chains[index]]);
