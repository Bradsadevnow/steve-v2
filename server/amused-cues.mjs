import { expressionCue, layer } from './expression-cues.mjs';

const caught = 'amused.caught_off_guard';
const holding = 'amused.holding_back_a_laugh';

const smirk = { expressions: { happy: 0.65 }, morphs: { Fcl_MTH_SkinFung_R: 0.95, Fcl_BRW_Fun: 0.40 } };
const grin = { expressions: { happy: 0.82 }, morphs: { Fcl_MTH_SkinFung_R: 0.32 } };
const laugh = { expressions: { happy: 0.82, aa: 0.53 }, morphs: { Fcl_EYE_Close: 0.36 } };

export const AMUSED_CUES = [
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
