import { expressionCue, layer } from './expression-cues.mjs';

// Amused moves, regrouped under Joy.
const caught = 'joy.caught_off_guard';
const holding = 'joy.holding_back_a_laugh';

const smirk = { expressions: { happy: 0.65 }, morphs: { Fcl_MTH_SkinFung_R: 0.95, Fcl_BRW_Fun: 0.40 } };
const grin = { expressions: { happy: 0.82 }, morphs: { Fcl_MTH_SkinFung_R: 0.32 } };
const laugh = { expressions: { happy: 0.82, aa: 0.53 }, morphs: { Fcl_EYE_Close: 0.36 } };

const AMUSED_CUES = [
  expressionCue('subtle_smirk', 'Subtle smirk', 'A line earns a quiet acknowledgment.', 'Quiet', [0.38, 0.62], 920, [holding], {
    face: layer(smirk, [0, 0], [0.23, 1], [0.72, 0.96], [1, 0]),
  }, ['satisfied_nod']),
  expressionCue('amused_glance', 'Look aside and smirk', 'Glance to the side, turn the head to follow, and hold a one-sided smile.', 'Quiet', [0.40, 0.64], 1120, [caught], {
    gaze: layer({ gaze: [-1.18, 0.045] }, [0, 0], [0.17, 1], [0.69, 0.96], [1, 0]),
    head: layer({ bones: { head: [0, -17, -3], neck: [0, -5, 0] } }, [0, 0], [0.10, 0], [0.34, 1], [0.69, 0.92], [1, 0]),
    face: layer(smirk, [0, 0], [0.17, 0.24], [0.35, 0.90], [0.73, 0.86], [1, 0]),
  }, ['lean_in']),
  expressionCue('suppressed_laugh', 'Stifle a laugh', 'Press the lips and narrow the eyes as the shoulders give a short bounce.', 'Quiet', [0.25, 0.50], 1150, [holding], {
    face: layer({ expressions: { happy: 0.38 }, morphs: { Fcl_MTH_Close: 0.65, Fcl_EYE_Close: 0.22 } },
      [0, 0], [0.20, 1], [0.72, 0.82], [1, 0]),
    torso: layer({ bones: { leftShoulder: [7, 0, 6], rightShoulder: [7, 0, -6] } },
      [0, 0], [0.28, 0.9], [0.43, 0.15], [0.62, 0.73], [0.78, 0.05], [1, 0]),
  }, ['side_eye']),
  expressionCue('knowing_grin', 'Tilt and smirk', 'Lift one corner of the mouth, then add a small head tilt.', 'Conversational', [0.45, 0.75], 1000, [holding, caught], {
    face: layer(grin, [0, 0], [0.25, 1], [0.67, 0.91], [1, 0]),
    head: layer({ bones: { head: [1, -8, -13], neck: [0, -2, -4] } },
      [0, 0], [0.19, 0], [0.52, 1], [0.70, 0.9], [1, 0]),
  }, ['open_palm']),
  expressionCue('chuckle', 'Chuckle', 'Open into a smile and give the chest and shoulders a couple of short laugh beats.', 'Conversational', [0.45, 0.75], 1250, [caught, holding], {
    face: layer(laugh, [0, 0], [0.18, 0.92], [0.40, 0.38], [0.59, 0.75], [0.76, 0.32], [1, 0]),
    torso: layer({ bones: { chest: [7, 0, 0], leftShoulder: [12, 0, 6], rightShoulder: [12, 0, -6] } },
      [0, 0], [0.23, 1], [0.41, 0.05], [0.57, 0.78], [0.78, 0.05], [1, 0]),
  }, ['side_eye']),
  expressionCue('disbelieving_laugh', 'Grin, shake head, and open a hand', 'Shake the head with a grin and lift one open hand.', 'Conversational', [0.50, 0.80], 1450, [caught], {
    face: layer(grin, [0, 0], [0.20, 0.98], [0.73, 0.86], [1, 0]),
    head: layer({ bones: { head: [0, 21, 4], neck: [0, 7, 0] } },
      [0, 0], [0.18, 1], [0.36, -0.83], [0.55, 0.49], [0.72, -0.22], [1, 0]),
    arms: layer({ bones: { rightUpperArm: [-28, -9, -26], rightLowerArm: [-11, 52, -9], rightHand: [10, 0, -18] } },
      [0, 0], [0.29, 0], [0.58, 1], [0.77, 0.96], [1, 0]),
  }),
  expressionCue('burst_of_laughter', 'Laugh with head back', 'Throw the head back and rock the shoulders in a sudden laugh.', 'Big', [0.75, 1], 1500, [caught], {
    face: layer(laugh, [0, 0], [0.10, 1], [0.31, 0.61], [0.45, 0.91], [0.73, 0.37], [1, 0]),
    head: layer({ bones: { head: [-30, 0, 4], neck: [-10, 0, 0] } },
      [0, 0], [0.15, 1], [0.44, 0.75], [0.68, 0.31], [1, 0]),
    torso: layer({ bones: { spine: [-8, 0, 0], chest: [-9, 0, 0], leftShoulder: [9, 0, 4], rightShoulder: [9, 0, -4] } },
      [0, 0], [0.13, 1], [0.33, 0.24], [0.46, 0.74], [0.66, 0.28], [1, 0]),
  }),
  expressionCue('uncontrollable_laugh', 'Laugh and fold forward', 'Bend forward through several shoulder bounces with an open smile.', 'Big', [0.75, 1], 2300, [caught], {
    face: layer(laugh, [0, 0], [0.15, 1], [0.32, 0.55], [0.45, 0.98], [0.61, 0.52], [0.74, 0.83], [1, 0]),
    head: layer({ bones: { head: [15, -4, -6], neck: [8, 0, 0] } }, [0, 0], [0.26, 1], [0.70, 0.87], [1, 0]),
    torso: layer({ bones: { spine: [22, 0, 0], chest: [13, 0, 0], leftShoulder: [13, 0, 6], rightShoulder: [13, 0, -6] } },
      [0, 0], [0.22, 1], [0.32, 0.64], [0.45, 0.98], [0.55, 0.65], [0.68, 0.91], [0.79, 0.57], [1, 0]),
  }),
  expressionCue('failed_composure', 'Laugh, compose, laugh again', 'Fold into a laugh, start to straighten up, then break into a second laugh.', 'Signature', [0.65, 1], 2850, [holding, caught], {
    face: layer(laugh, [0, 0], [0.13, 0.47], [0.31, 0.03], [0.47, 0], [0.55, 0.08], [0.62, 1], [0.73, 0.55], [0.82, 0.89], [1, 0]),
    head: layer({ bones: { head: [17, 0, -9], neck: [5, 0, 0] } },
      [0, 0], [0.16, 0.49], [0.37, -0.13], [0.52, -0.22], [0.65, 1], [0.86, 0.72], [1, 0]),
    torso: layer({ bones: { spine: [17, 0, 0], chest: [10, 0, 0], leftShoulder: [13, 0, 8], rightShoulder: [13, 0, -8] } },
      [0, 0], [0.17, 0.49], [0.36, 0.04], [0.53, 0], [0.66, 0.95], [0.73, 0.45], [0.83, 0.89], [1, 0]),
  }),
];

// Happy moves, regrouped under Joy.
const pleased = 'joy.pleased_you_agreed';
const relieved = 'joy.relieved_it_worked';

const warmSmile = { expressions: { happy: 0.76 }, morphs: { Fcl_BRW_Joy: 0.36 } };
const relief = { expressions: { happy: 0.62, relaxed: 0.38 }, morphs: { Fcl_EYE_Close: 0.35 } };
const brightSmile = { expressions: { happy: 0.94, aa: 0.17 }, morphs: { Fcl_BRW_Joy: 0.42 } };
const raiseRightArm = { bones: { rightUpperArm: [-37, -8, -38], rightLowerArm: [-15, 54, -17], rightHand: [11, 0, -13] } };
const raiseBothArms = { bones: {
  leftUpperArm: [-34, 9, 39], leftLowerArm: [-13, -54, 18], leftHand: [11, 0, 12],
  rightUpperArm: [-34, -9, -39], rightLowerArm: [-13, 54, -18], rightHand: [11, 0, -12],
} };

const HAPPY_CUES = [
  expressionCue('pleased_smile', 'Smile', 'Hold a warm smile with a slight lift of the brows.', 'Quiet', [0.43, 0.65], 1050, [pleased, relieved], {
    face: layer(warmSmile, [0, 0], [0.24, 1], [0.72, 0.92], [1, 0]),
  }, ['satisfied_nod']),
  expressionCue('relieved_release', 'Smile and drop shoulders', 'Lift the chest and shoulders briefly, then let the shoulders fall into a smile.', 'Quiet', [0.46, 0.69], 1550, [relieved], {
    torso: layer({ bones: { chest: [-15, 0, 0], leftShoulder: [8, 0, 9], rightShoulder: [8, 0, -9] } },
      [0, 0], [0.22, 0.78], [0.40, 0.62], [0.60, -1], [0.78, -0.64], [1, 0]),
    face: layer(relief, [0, 0], [0.24, 0.25], [0.53, 1], [0.74, 0.65], [1, 0]),
  }, ['side_eye']),
  expressionCue('proud_lift', 'Chin lift and smile', 'Lift the chin slightly and hold a smile.', 'Quiet', [0.45, 0.69], 1150, [pleased], {
    head: layer({ bones: { head: [-13, 1, -2], neck: [-6, 0, 0] } }, [0, 0], [0.29, 1], [0.67, 0.93], [1, 0]),
    face: layer(warmSmile, [0, 0], [0.28, 0.72], [0.51, 1], [0.73, 0.88], [1, 0]),
  }, ['open_palm']),
  expressionCue('grateful_bow', 'Small bow', 'Dip the head and upper body together with a small smile.', 'Conversational', [0.54, 0.77], 1350, [pleased, relieved], {
    head: layer({ bones: { head: [20, 0, 0], neck: [7, 0, 0] } }, [0, 0], [0.33, 1], [0.54, 0.82], [1, 0]),
    torso: layer({ bones: { spine: [12, 0, 0], chest: [8, 0, 0] } }, [0, 0], [0.40, 1], [0.63, 0.80], [1, 0]),
    face: layer(warmSmile, [0, 0], [0.23, 0.62], [0.62, 1], [0.79, 0.72], [1, 0]),
  }),
  expressionCue('eager_lean', 'Eager lean', 'Lean toward the host when good news opens up something fun.', 'Conversational', [0.54, 0.78], 1350, [pleased], {
    torso: layer({ bones: { spine: [13, 0, 0], chest: [13, 0, 0] } }, [0, 0], [0.25, 1], [0.69, 0.94], [1, 0]),
    head: layer({ bones: { head: [-9, 4, -5], neck: [-5, 0, 0] } }, [0, 0], [0.18, 0.68], [0.42, 1], [0.71, 0.87], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.19, 1], [0.73, 0.72], [1, 0]),
  }, ['open_palm']),
  expressionCue('small_win', 'One-arm pump', 'Raise and pull in one arm on a short celebratory beat.', 'Conversational', [0.56, 0.80], 1150, [pleased, relieved], {
    arms: layer(raiseRightArm, [0, 0], [0.23, 1], [0.48, 0.72], [0.66, 0.79], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.24, 1], [0.65, 0.77], [1, 0]),
  }, ['satisfied_nod']),
  expressionCue('open_celebration', 'Spread both arms', 'Open both arms wide and lift the chest with a big smile.', 'Big', [0.76, 1], 1650, [pleased], {
    arms: layer({ bones: {
      leftUpperArm: [-18, -10, 67], leftLowerArm: [-4, -17, 10], leftHand: [8, 0, 9],
      rightUpperArm: [-18, 10, -67], rightLowerArm: [-4, 17, -10], rightHand: [8, 0, -9],
    } }, [0, 0], [0.23, 1], [0.49, 0.91], [0.72, 0.84], [1, 0]),
    torso: layer({ bones: { chest: [-13, 0, 0], leftShoulder: [-8, 0, 6], rightShoulder: [-8, 0, -6] } },
      [0, 0], [0.27, 1], [0.65, 0.74], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.20, 1], [0.74, 0.9], [1, 0]),
  }),
  expressionCue('double_pump', 'Two-arm double pump', 'Pump both arms twice while smiling.', 'Big', [0.76, 1], 1750, [pleased, relieved], {
    arms: layer(raiseBothArms, [0, 0], [0.22, 1], [0.39, 0.40], [0.56, 0.96], [0.73, 0.43], [1, 0]),
    torso: layer({ bones: { spine: [7, 0, 0], chest: [-10, 0, 0], leftShoulder: [7, 0, 6], rightShoulder: [7, 0, -6] } },
      [0, 0], [0.24, 1], [0.42, 0.21], [0.58, 0.86], [0.76, 0.20], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.24, 1], [0.42, 0.63], [0.58, 0.96], [0.78, 0.62], [1, 0]),
  }),
  expressionCue('playing_it_cool', 'Look aside, pump one arm, settle', 'Glance to one side, give a small one-arm celebration, then settle facing forward.', 'Signature', [0.72, 1], 2520, [pleased], {
    gaze: layer({ gaze: [0.83, 0.04] }, [0, 0], [0.20, 1], [0.36, 0.87], [0.50, 0], [1, 0]),
    head: layer({ bones: { head: [-12, 10, -5], neck: [-4, 3, 0] } },
      [0, 0], [0.22, 0.60], [0.40, 0.15], [0.61, 0.12], [0.79, 1], [0.91, 0.67], [1, 0]),
    arms: layer(raiseRightArm, [0, 0], [0.43, 0], [0.56, 0.85], [0.70, 0], [1, 0]),
    face: layer(warmSmile, [0, 0], [0.29, 0.24], [0.48, 0.23], [0.58, 1], [0.76, 0.77], [1, 0]),
  }),
];

export const JOY_CUES = [...AMUSED_CUES, ...HAPPY_CUES];
