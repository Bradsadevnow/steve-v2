import { expressionCue, layer } from './expression-cues.mjs';

const consequence = 'curious.unexplored_consequence';
const reasoning = 'curious.wants_your_reasoning';

const attentive = { expressions: { relaxed: 0.24 }, morphs: { Fcl_BRW_Fun: 0.46 } };
const intrigued = { expressions: { surprised: 0.36, happy: 0.36 }, morphs: { Fcl_BRW_Surprised: 0.32 } };

export const CURIOUS_CUES = [
  expressionCue('inquisitive_tilt', 'Inquisitive tilt', 'Tilt toward the speaker when a detail deserves a closer listen.', 'Quiet', [0.46, 0.67], 1250, [reasoning], {
    head: layer({ bones: { head: [-4, 5, -17], neck: [0, 0, -5] } },
      [0, 0], [0.27, 1], [0.72, 0.92], [1, 0]),
    face: layer(attentive, [0, 0], [0.29, 0.84], [0.70, 0.72], [1, 0]),
  }, ['open_palm']),
  expressionCue('sideways_study', 'Sideways study', 'Look a thought over from the side before giving the speaker your attention again.', 'Quiet', [0.47, 0.68], 1410, [consequence, reasoning], {
    gaze: layer({ gaze: [0.92, -0.15] }, [0, 0], [0.18, 1], [0.63, 0.90], [0.90, 0], [1, 0]),
    head: layer({ bones: { head: [5, 12, 5], neck: [0, 5, 2] } },
      [0, 0], [0.10, 0.03], [0.35, 0.82], [0.62, 0.78], [1, 0]),
  }, ['small_smile']),
  expressionCue('listening_lean', 'Listening lean', 'Settle forward and stay attentive while the host finishes the thought.', 'Quiet', [0.46, 0.68], 1740, [reasoning], {
    torso: layer({ bones: { spine: [13, 0, 0], chest: [11, 0, 0] } },
      [0, 0], [0.29, 1], [0.78, 0.97], [1, 0]),
    head: layer({ bones: { head: [-6, 0, 3], neck: [-4, 0, 0] } },
      [0, 0], [0.26, 0.93], [0.76, 0.9], [1, 0]),
  }, ['small_smile']),
  expressionCue('go_on', 'Go on', 'Give one open-handed invitation for the speaker to keep going.', 'Conversational', [0.54, 0.76], 1380, [reasoning, consequence], {
    arms: layer({ bones: { rightUpperArm: [-30, -10, -25], rightLowerArm: [-14, 54, -10], rightHand: [10, 0, -18] } },
      [0, 0], [0.21, 0.60], [0.43, 1], [0.69, 0.82], [1, 0]),
    head: layer({ bones: { head: [14, 0, 1], neck: [5, 0, 0] } },
      [0, 0], [0.31, 0], [0.49, 1], [0.64, 0.46], [0.89, 0], [1, 0]),
  }, ['small_smile']),
  expressionCue('following_nods', 'Following nods', 'Track two parts of an explanation with two light nods.', 'Conversational', [0.53, 0.75], 1530, [reasoning], {
    head: layer({ bones: { head: [17, -2, 2], neck: [5, 0, 0] } },
      [0, 0], [0.22, 1], [0.41, 0.02], [0.58, 0.73], [0.80, 0.06], [1, 0]),
    face: layer(attentive, [0, 0], [0.19, 0.74], [0.70, 0.70], [1, 0]),
  }, ['lean_in']),
  expressionCue('follow_that_thought', 'Follow that thought', 'Trace an implication with the eyes and one hand, then bring the attention back to the host.', 'Conversational', [0.57, 0.80], 1640, [consequence], {
    gaze: layer({ gaze: [-0.86, 0.17] }, [0, 0], [0.21, 0.91], [0.44, 1], [0.64, -0.19], [0.80, 0], [1, 0]),
    head: layer({ bones: { head: [-6, -14, -4], neck: [-2, -4, 0] } },
      [0, 0], [0.16, 0.46], [0.38, 1], [0.63, -0.26], [0.83, 0], [1, 0]),
    arms: layer({ bones: { rightUpperArm: [-29, -8, -34], rightLowerArm: [-9, 39, 12], rightHand: [-11, 0, -18] } },
      [0, 0], [0.19, 0], [0.38, 1], [0.56, 0.78], [0.72, 0.21], [1, 0]),
  }, ['small_smile']),
  expressionCue('keen_interest', 'Keen interest', 'Brighten and lean in when a brand-new idea opens up.', 'Big', [0.72, 0.95], 1480, [consequence], {
    face: layer(intrigued, [0, 0], [0.19, 1], [0.40, 0.88], [0.75, 0.72], [1, 0]),
    torso: layer({ bones: { spine: [18, 0, 0], chest: [16, 0, 0], leftShoulder: [3, 0, 5], rightShoulder: [3, 0, -5] } },
      [0, 0], [0.28, 1], [0.62, 0.89], [0.78, 0.69], [1, 0]),
    head: layer({ bones: { head: [-12, 3, -3], neck: [-6, 0, 0] } },
      [0, 0], [0.24, 1], [0.68, 0.74], [1, 0]),
  }),
  expressionCue('tell_me_more', 'Tell me more', 'Open both hands for an emphatic invitation to unpack the good part.', 'Big', [0.72, 0.96], 1710, [reasoning, consequence], {
    arms: layer({ bones: {
      leftUpperArm: [-32, 13, 34], leftLowerArm: [-12, -47, 5], leftHand: [14, 0, 14],
      rightUpperArm: [-32, -13, -34], rightLowerArm: [-12, 47, -5], rightHand: [14, 0, -14],
    } }, [0, 0], [0.31, 1], [0.58, 0.90], [0.77, 0.67], [1, 0]),
    torso: layer({ bones: { spine: [10, 0, 0], chest: [8, 0, 0] } },
      [0, 0], [0.26, 0.93], [0.64, 0.79], [1, 0]),
    face: layer(intrigued, [0, 0], [0.24, 0.83], [0.68, 0.80], [1, 0]),
  }),
  expressionCue('connecting_the_dots', 'Connecting the dots', 'Study a detail off to one side, then come back with a lean and a deliberate nod as the idea clicks.', 'Signature', [0.69, 0.97], 2520, [consequence, reasoning], {
    gaze: layer({ gaze: [0.71, -0.27] },
      [0, 0], [0.17, 1], [0.43, 0.91], [0.55, -0.11], [0.72, 0], [1, 0]),
    head: layer({ bones: { head: [15, 8, 5], neck: [3, 2, 0] } },
      [0, 0], [0.20, 0.68], [0.40, 0.59], [0.55, -0.20], [0.69, 0.85], [0.83, 0.18], [1, 0]),
    torso: layer({ bones: { spine: [14, 0, 0], chest: [11, 0, 0] } },
      [0, 0], [0.42, 0], [0.65, 1], [0.79, 0.85], [1, 0]),
    face: layer(intrigued, [0, 0], [0.31, 0.13], [0.46, 0.17], [0.59, 1], [0.76, 0.85], [1, 0]),
  }),
];
