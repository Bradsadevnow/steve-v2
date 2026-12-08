import { expressionCue, layer } from './expression-cues.mjs';

const limits = [0.35, 1];
const hold = [[0, 0], [0.23, 1], [0.7, 1], [1, 0]];
// Long enough to keep a lean, a smirk or a look through a whole sentence.
export const MAX_HOLD_MS = 6000;

export const INDEPENDENT_CUES = [
  expressionCue('eyes_glance_left', 'Eyes left', 'Move the eyes to the left and back.', 'Quiet', limits, 680, [], {
    gaze: layer({ gaze: [-0.95, 0] }, ...hold),
  }),
  expressionCue('eyes_glance_right', 'Eyes right', 'Move the eyes to the right and back.', 'Quiet', limits, 680, [], {
    gaze: layer({ gaze: [0.95, 0] }, ...hold),
  }),
  expressionCue('head_turn_left', 'Head left', 'Turn the head to the left and back.', 'Conversational', limits, 850, [], {
    head: layer({ bones: { head: [0, -27, 0] } }, ...hold),
  }),
  expressionCue('head_turn_right', 'Head right', 'Turn the head to the right and back.', 'Conversational', limits, 850, [], {
    head: layer({ bones: { head: [0, 27, 0] } }, ...hold),
  }),
  expressionCue('head_shake', 'Head shake', 'Shake the head side to side once.', 'Conversational', limits, 920, [], {
    head: layer({ bones: { head: [0, 22, 0] } }, [0, 0], [0.23, 1], [0.56, -1], [0.78, 0.34], [1, 0]),
  }),
  expressionCue('brow_raise', 'Brow raise', 'Lift and settle the eyebrows.', 'Quiet', limits, 850, [], {
    brows: layer({ morphs: { Fcl_BRW_Surprised: 0.92 } }, ...hold),
  }),
].map(cue => ({
  ...cue,
  independent: true,
  ...(cue.id !== 'head_shake' && {
    holdTiming: { enterMs: Math.round(cue.durationMs * hold[1][0]), exitMs: Math.round(cue.durationMs * (1 - hold[2][0])) },
  }),
}));
