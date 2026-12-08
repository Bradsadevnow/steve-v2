import { expressionCue, layer } from './expression-cues.mjs';

// Surprised moves, regrouped under Excitement.
const reversal = 'excitement.reversal';
const caught = 'excitement.bluff_called';

const browsUp = { expressions: { surprised: 0.66 }, morphs: { Fcl_BRW_Surprised: 0.55 } };
const openSurprise = { expressions: { surprised: 0.92, oh: 0.38 }, morphs: { Fcl_BRW_Surprised: 0.43 } };

export const EXCITEMENT_CUES = [
  expressionCue('brow_pop', 'Quick surprise', 'Lift the brows and widen the eyes in a short whole-face reaction.', 'Quiet', [0.48, 0.70], 830, [reversal, caught], {
    face: layer(browsUp, [0, 0], [0.18, 1], [0.47, 0.89], [0.73, 0.46], [1, 0]),
  }, ['satisfied_nod']),
  expressionCue('quick_look_up', 'Quick look up', 'Send the eyes upward first and lift the chin to follow.', 'Quiet', [0.47, 0.69], 1000, [reversal], {
    gaze: layer({ gaze: [0.05, 0.42] }, [0, 0], [0.17, 1], [0.55, 0.94], [0.83, 0.32], [1, 0]),
    head: layer({ bones: { head: [-15, 3, 2], neck: [-5, 0, 0] } },
      [0, 0], [0.10, 0.05], [0.33, 1], [0.62, 0.91], [1, 0]),
  }, ['small_smile']),
  expressionCue('startled_blink', 'Blink and flinch', 'Blink sharply as the shoulders jump, then settle.', 'Quiet', [0.49, 0.71], 820, [reversal], {
    face: layer({ morphs: { Fcl_EYE_Close: 1, Fcl_BRW_Surprised: 0.20 } },
      [0, 0], [0.13, 1], [0.28, 0.10], [0.41, 0.72], [0.61, 0], [1, 0]),
    torso: layer({ bones: { leftShoulder: [9, 0, 10], rightShoulder: [9, 0, -10], chest: [-5, 0, 0] } },
      [0, 0], [0.17, 1], [0.39, 0.34], [0.50, 0.58], [0.76, 0.18], [1, 0]),
  }, ['side_eye']),
  expressionCue('double_take', 'Double take', 'Glance away, snap the head back across center, and hold a surprised look.', 'Conversational', [0.58, 0.82], 1390, [caught, reversal], {
    head: layer({ bones: { head: [2, -24, -4], neck: [0, -7, 0] } },
      [0, 0], [0.22, 0.83], [0.40, 0.62], [0.50, -0.75], [0.64, -0.23], [0.84, -0.06], [1, 0]),
    gaze: layer({ gaze: [-0.91, 0.055] }, [0, 0], [0.17, 1], [0.35, 0.82], [0.45, -0.26], [0.66, 0], [1, 0]),
    face: layer(openSurprise, [0, 0], [0.18, 0.21], [0.39, 0.16], [0.54, 1], [0.77, 0.90], [1, 0]),
  }, ['open_palm']),
  expressionCue('little_recoil', 'Little recoil', 'Draw back briefly when new information changes the stakes.', 'Conversational', [0.57, 0.81], 1200, [reversal, caught], {
    torso: layer({ bones: { spine: [-14, 0, 0], chest: [-13, 0, 1] } },
      [0, 0], [0.22, 1], [0.51, 0.81], [0.78, 0.39], [1, 0]),
    head: layer({ bones: { head: [9, 0, 6], neck: [-5, 0, 0] } }, [0, 0], [0.27, 1], [0.63, 0.68], [1, 0]),
    face: layer(openSurprise, [0, 0], [0.23, 1], [0.67, 0.74], [1, 0]),
  }),
  expressionCue('wait_a_second', 'Wait a second', 'Lift a hand and hang on a beat when an unexpected claim needs a closer look.', 'Conversational', [0.58, 0.80], 1510, [caught], {
    arms: layer({ bones: { rightUpperArm: [-34, -10, -25], rightLowerArm: [-16, 48, 8], rightHand: [-18, 8, -12] } },
      [0, 0], [0.21, 0.72], [0.41, 1], [0.72, 0.92], [1, 0]),
    head: layer({ bones: { head: [3, 0, -10], neck: [-4, 0, -3] } }, [0, 0], [0.35, 1], [0.71, 0.92], [1, 0]),
    face: layer(browsUp, [0, 0], [0.17, 1], [0.61, 0.72], [1, 0]),
  }, ['lean_in']),
  expressionCue('startled_jolt', 'Sharp recoil', 'Jolt the shoulders and upper body backward with a surprised face.', 'Big', [0.76, 1], 1360, [reversal], {
    torso: layer({ bones: { spine: [-16, 0, 0], chest: [-18, 0, 0], leftShoulder: [14, 0, 12], rightShoulder: [14, 0, -12] } },
      [0, 0], [0.10, 1], [0.24, 0.66], [0.39, 0.18], [0.48, 0.36], [0.71, 0.14], [1, 0]),
    head: layer({ bones: { head: [-21, 0, 3], neck: [-10, 0, 0] } },
      [0, 0], [0.12, 1], [0.33, 0.28], [0.47, -0.13], [0.65, 0.17], [1, 0]),
    face: layer(openSurprise, [0, 0], [0.13, 1], [0.53, 0.92], [0.76, 0.57], [1, 0]),
  }),
  expressionCue('hands_up_surprise', 'Hands up', 'Bring both hands up as if to say the twist caught Steve completely unprepared.', 'Big', [0.76, 1], 1800, [caught, reversal], {
    arms: layer({ bones: {
      leftUpperArm: [-39, 10, 36], leftLowerArm: [-16, -53, -10], leftHand: [-14, -4, 15],
      rightUpperArm: [-39, -10, -36], rightLowerArm: [-16, 53, 10], rightHand: [-14, 4, -15],
    } }, [0, 0], [0.22, 1], [0.48, 0.90], [0.71, 0.85], [1, 0]),
    torso: layer({ bones: { chest: [-10, 0, 0], leftShoulder: [4, 0, 6], rightShoulder: [4, 0, -6] } },
      [0, 0], [0.22, 1], [0.62, 0.78], [1, 0]),
    face: layer(openSurprise, [0, 0], [0.17, 1], [0.61, 0.98], [0.82, 0.6], [1, 0]),
  }),
  expressionCue('slow_realization', 'Glance down, then look up wide-eyed', 'Look down for a beat, then lift the head and open the eyes and mouth.', 'Signature', [0.69, 1], 2560, [reversal, caught], {
    gaze: layer({ gaze: [-0.57, -0.26] }, [0, 0], [0.18, 1], [0.42, 0.88], [0.58, -0.20], [0.75, 0], [1, 0]),
    head: layer({ bones: { head: [-16, 5, -7], neck: [-4, 0, -3] } },
      [0, 0], [0.21, -0.44], [0.44, -0.32], [0.58, 1], [0.78, 0.85], [1, 0]),
    torso: layer({ bones: { chest: [-12, 0, 0], spine: [-8, 0, 0] } },
      [0, 0], [0.41, 0], [0.60, 1], [0.78, 0.64], [1, 0]),
    face: layer(openSurprise, [0, 0], [0.23, 0.08], [0.46, 0.11], [0.59, 1], [0.76, 0.96], [1, 0]),
  }),
];
