import { expressionCue, layer } from './expression-cues.mjs';

// Nervous moves, regrouped under Anxiety.
const uncertainBit = 'anxiety.bit_might_miss';
const overcommitted = 'anxiety.overcommitted';

const worried = { expressions: { sad: 0.26 }, morphs: { Fcl_BRW_Sorrow: 0.58, Fcl_MTH_Small: 0.34 } };
const forcedSmile = { expressions: { happy: 0.58 }, morphs: { Fcl_BRW_Sorrow: 0.47, Fcl_MTH_SkinFung_L: 0.26 } };

export const ANXIETY_CUES = [
  expressionCue('nervous_lip_press', 'Nervous lip press', 'Press the lips as Steve waits to see if the joke lands.', 'Quiet', [0.49, 0.72], 1250, [uncertainBit], {
    face: layer({ morphs: { Fcl_MTH_Close: 0.79, Fcl_MTH_Small: 0.20, Fcl_BRW_Sorrow: 0.60 } },
      [0, 0], [0.24, 1], [0.71, 0.93], [1, 0]),
    gaze: layer({ gaze: [0.03, -0.24] }, [0, 0], [0.32, 1], [0.74, 0.85], [1, 0]),
  }),
  expressionCue('fidgeting_glance', 'Fidgeting glance', 'Check each side quickly while waiting for the other person to react.', 'Quiet', [0.49, 0.73], 1330, [uncertainBit, overcommitted], {
    gaze: layer({ gaze: [0.88, -0.12] }, [0, 0], [0.17, 1], [0.31, 0.75], [0.48, -0.89], [0.62, -0.75], [0.81, 0.12], [1, 0]),
    head: layer({ bones: { head: [4, 10, 3], neck: [0, 3, 0] } },
      [0, 0], [0.22, 0.72], [0.39, 0.16], [0.56, -0.58], [0.76, 0.10], [1, 0]),
  }, ['small_smile']),
  expressionCue('bracing_breath', 'Lift shoulders and hold', 'Raise and tense the shoulders with a worried face, hold briefly, then release.', 'Quiet', [0.49, 0.74], 1540, [overcommitted], {
    torso: layer({ bones: { chest: [-11, 0, 0], leftShoulder: [9, 0, 12], rightShoulder: [9, 0, -12] } },
      [0, 0], [0.31, 1], [0.62, 0.94], [0.82, 0.32], [1, 0]),
    face: layer(worried, [0, 0], [0.22, 0.58], [0.58, 0.89], [0.77, 0.49], [1, 0]),
  }),
  expressionCue('hesitant_start', 'Start to raise a hand, then drop it', 'Partly raise one hand, hesitate, then drop it without finishing the gesture.', 'Conversational', [0.55, 0.79], 1420, [uncertainBit, overcommitted], {
    arms: layer({ bones: { rightUpperArm: [-29, -8, -25], rightLowerArm: [-11, 49, 6], rightHand: [12, 0, -11] } },
      [0, 0], [0.26, 0.91], [0.44, 0.88], [0.67, 0.15], [0.81, 0], [1, 0]),
    head: layer({ bones: { head: [11, -7, 4], neck: [4, -2, 0] } },
      [0, 0], [0.29, 0.22], [0.60, 1], [0.77, 0.62], [1, 0]),
    face: layer(worried, [0, 0], [0.19, 0.71], [0.57, 1], [0.77, 0.67], [1, 0]),
  }),
  expressionCue('tentative_nod', 'Tentative nod', 'Give one small nod, then a second smaller one while looking for reassurance.', 'Conversational', [0.55, 0.80], 1530, [uncertainBit], {
    head: layer({ bones: { head: [17, 0, 2], neck: [5, 0, 0] } },
      [0, 0], [0.23, 1], [0.42, 0.18], [0.59, 0.54], [0.74, 0.24], [1, 0]),
    gaze: layer({ gaze: [0.44, -0.20] }, [0, 0], [0.28, 0.20], [0.52, 1], [0.70, 0.76], [1, 0]),
    face: layer(forcedSmile, [0, 0], [0.24, 0.82], [0.63, 0.56], [1, 0]),
  }),
  expressionCue('checking_the_room', 'Look both ways with a tight smile', 'Move the eyes and head from one side to the other while holding a tight smile.', 'Conversational', [0.57, 0.81], 1800, [uncertainBit, overcommitted], {
    gaze: layer({ gaze: [-1.01, 0.08] }, [0, 0], [0.20, 1], [0.38, 0.93], [0.58, -0.80], [0.77, -0.64], [1, 0]),
    head: layer({ bones: { head: [-2, -17, -4], neck: [1, -5, 0] } },
      [0, 0], [0.25, 0.80], [0.41, 0.71], [0.64, -0.72], [0.79, -0.61], [1, 0]),
    face: layer(forcedSmile, [0, 0], [0.19, 0.90], [0.53, 0.72], [0.71, 0.84], [1, 0]),
  }),
  expressionCue('nervous_brace', 'Hunch with elbows in', 'Round forward, lift the shoulders, and draw both elbows close.', 'Big', [0.73, 0.98], 1620, [overcommitted], {
    torso: layer({ bones: { spine: [14, 0, 0], chest: [14, 0, 0], leftShoulder: [13, 0, 9], rightShoulder: [13, 0, -9] } },
      [0, 0], [0.28, 1], [0.64, 0.95], [0.79, 0.54], [1, 0]),
    arms: layer({ bones: {
      leftUpperArm: [-15, -6, -7], leftLowerArm: [-12, -30, 9], rightUpperArm: [-15, 6, 7], rightLowerArm: [-12, 30, -9],
    } }, [0, 0], [0.31, 1], [0.69, 0.88], [1, 0]),
    head: layer({ bones: { head: [12, 4, -6], neck: [4, 0, -1] } }, [0, 0], [0.26, 0.89], [0.68, 0.82], [1, 0]),
    face: layer(worried, [0, 0], [0.25, 1], [0.70, 0.90], [1, 0]),
  }),
  expressionCue('backpedal', 'Pull back with both hands up', 'Recoil at the chest and lift both hands close in front, with two short arm beats.', 'Big', [0.73, 1], 1820, [overcommitted], {
    arms: layer({ bones: {
      leftUpperArm: [-36, 14, 28], leftLowerArm: [-17, -47, -4], leftHand: [-15, 0, 12],
      rightUpperArm: [-36, -14, -28], rightLowerArm: [-17, 47, 4], rightHand: [-15, 0, -12],
    } }, [0, 0], [0.24, 1], [0.39, 0.58], [0.55, 0.84], [0.76, 0.59], [1, 0]),
    torso: layer({ bones: { spine: [-12, 4, 0], chest: [-13, 3, 0], leftShoulder: [6, 0, 8], rightShoulder: [6, 0, -8] } },
      [0, 0], [0.23, 1], [0.58, 0.82], [0.79, 0.42], [1, 0]),
    head: layer({ bones: { head: [12, -6, 7], neck: [5, -2, 0] } }, [0, 0], [0.30, 0.96], [0.66, 0.73], [1, 0]),
    face: layer(worried, [0, 0], [0.23, 0.97], [0.62, 0.91], [0.77, 0.78], [1, 0]),
  }),
  expressionCue('act_natural', 'Glance, flinch, then smile', 'Glance aside, flinch through the shoulders, then straighten with a tight smile.', 'Signature', [0.70, 1], 2550, [uncertainBit, overcommitted], {
    gaze: layer({ gaze: [0.96, -0.12] }, [0, 0], [0.15, 1], [0.35, 0.81], [0.49, -0.23], [0.66, 0], [1, 0]),
    head: layer({ bones: { head: [13, 10, -4], neck: [5, 3, 0] } },
      [0, 0], [0.26, 0.68], [0.40, 1], [0.61, -0.42], [0.78, -0.22], [1, 0]),
    torso: layer({ bones: { spine: [11, 0, 0], chest: [13, 0, 0], leftShoulder: [12, 0, 9], rightShoulder: [12, 0, -9] } },
      [0, 0], [0.26, 0.22], [0.40, 1], [0.54, 0.44], [0.68, -0.41], [0.84, -0.16], [1, 0]),
    face: layer(forcedSmile, [0, 0], [0.21, 0.14], [0.45, 0.27], [0.64, 1], [0.81, 0.96], [1, 0]),
  }),
];
