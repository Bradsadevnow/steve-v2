import { expressionCue, layer } from './expression-cues.mjs';

// Sad moves, regrouped under Sadness.
const disappointed = 'sadness.bit_fell_flat';
const leftOut = 'sadness.left_out';

const downcast = { expressions: { sad: 0.67 }, morphs: { Fcl_BRW_Sorrow: 0.46, Fcl_MTH_Down: 0.34 } };
const heavyFace = { expressions: { sad: 0.84 }, morphs: { Fcl_BRW_Sorrow: 0.57, Fcl_EYE_Close: 0.16 } };

export const SADNESS_CUES = [
  expressionCue('soft_frown', 'Soft frown', 'Lower the mouth corners and lift the inner brows for a short hold.', 'Quiet', [0.49, 0.73], 1350, [disappointed, leftOut], {
    face: layer(downcast, [0, 0], [0.26, 0.89], [0.68, 1], [0.81, 0.85], [1, 0]),
  }),
  expressionCue('eyes_drop', 'Look down', 'Drop the gaze and let the chin follow before looking ahead again.', 'Quiet', [0.48, 0.72], 1430, [leftOut], {
    gaze: layer({ gaze: [-0.08, -0.55] }, [0, 0], [0.23, 1], [0.70, 0.94], [1, 0]),
    head: layer({ bones: { head: [11, -2, -3], neck: [3, 0, 0] } },
      [0, 0], [0.31, 0.98], [0.71, 0.86], [1, 0]),
  }, ['soft_frown']),
  expressionCue('quiet_sigh', 'Sigh and drop shoulders', 'Lift the chest and shoulders briefly, then drop them as the mouth opens slightly.', 'Quiet', [0.49, 0.74], 1630, [disappointed], {
    torso: layer({ bones: { chest: [-12, 0, 0], leftShoulder: [9, 0, 9], rightShoulder: [9, 0, -9] } },
      [0, 0], [0.22, 0.84], [0.38, 0.82], [0.62, -1], [0.81, -0.61], [1, 0]),
    face: layer({ expressions: { sad: 0.39, oh: 0.16 }, morphs: { Fcl_BRW_Sorrow: 0.39 } },
      [0, 0], [0.32, 0.47], [0.57, 1], [0.78, 0.76], [1, 0]),
  }),
  expressionCue('slow_sad_nod', 'Slow nod', 'Give one slow downward nod with a still, lowered expression.', 'Conversational', [0.55, 0.79], 1710, [leftOut, disappointed], {
    head: layer({ bones: { head: [19, 0, 3], neck: [7, 0, 0] } },
      [0, 0], [0.36, 1], [0.57, 0.89], [0.80, 0.30], [1, 0]),
    face: layer(downcast, [0, 0], [0.22, 0.75], [0.67, 0.82], [1, 0]),
  }),
  expressionCue('downcast_turn', 'Turn aside and lower gaze', 'Turn the head aside while holding the eyes down and the mouth corners lowered.', 'Conversational', [0.56, 0.80], 1840, [leftOut], {
    gaze: layer({ gaze: [-0.74, -0.43] }, [0, 0], [0.24, 0.97], [0.70, 0.93], [1, 0]),
    head: layer({ bones: { head: [15, -19, 6], neck: [6, -6, 1] } },
      [0, 0], [0.33, 1], [0.71, 0.98], [1, 0]),
    face: layer(downcast, [0, 0], [0.25, 0.75], [0.69, 0.84], [1, 0]),
  }),
  expressionCue('hands_fall', 'Start a gesture, then drop both hands', 'Start to raise both hands, then let them fall as the chest rounds forward.', 'Conversational', [0.56, 0.82], 1570, [disappointed], {
    arms: layer({ bones: {
      leftUpperArm: [-22, 10, 22], leftLowerArm: [-8, -37, 6], leftHand: [8, 0, 8],
      rightUpperArm: [-22, -10, -22], rightLowerArm: [-8, 37, -6], rightHand: [8, 0, -8],
    } }, [0, 0], [0.26, 0.77], [0.41, 0.73], [0.61, -0.20], [0.75, -0.10], [1, 0]),
    torso: layer({ bones: { chest: [13, 0, 0], spine: [8, 0, 0] } },
      [0, 0], [0.33, 0.12], [0.61, 1], [0.80, 0.71], [1, 0]),
    face: layer(downcast, [0, 0], [0.24, 0.46], [0.60, 0.94], [0.76, 0.87], [1, 0]),
  }),
  expressionCue('heavy_slump', 'Drop into a slump', 'Let the chest, shoulders, and head sink together and hold the gaze low.', 'Big', [0.72, 1], 2150, [disappointed, leftOut], {
    torso: layer({ bones: { spine: [19, 0, 0], chest: [17, 0, 0], leftShoulder: [-7, 0, -9], rightShoulder: [-7, 0, 9] } },
      [0, 0], [0.37, 1], [0.72, 0.96], [1, 0]),
    head: layer({ bones: { head: [17, 0, 2], neck: [7, 0, 0] } }, [0, 0], [0.40, 1], [0.73, 0.93], [1, 0]),
    gaze: layer({ gaze: [0.03, -0.48] }, [0, 0], [0.29, 1], [0.75, 0.90], [1, 0]),
    face: layer(heavyFace, [0, 0], [0.30, 0.96], [0.73, 0.91], [1, 0]),
  }),
  expressionCue('fold_inward', 'Curl shoulders and arms inward', 'Round and angle the chest, draw the arms inward, and lower the head.', 'Big', [0.72, 0.98], 2270, [leftOut], {
    torso: layer({ bones: { spine: [12, -11, -3], chest: [13, -14, -4], leftShoulder: [5, 0, -8], rightShoulder: [5, 0, 8] } },
      [0, 0], [0.39, 1], [0.74, 0.95], [1, 0]),
    arms: layer({ bones: {
      leftUpperArm: [-13, -8, -7], leftLowerArm: [-7, -26, 9], rightUpperArm: [-13, 8, 7], rightLowerArm: [-7, 26, -9],
    } }, [0, 0], [0.33, 0.92], [0.73, 0.83], [1, 0]),
    head: layer({ bones: { head: [14, -10, 10], neck: [4, -5, 1] } },
      [0, 0], [0.38, 1], [0.74, 0.95], [1, 0]),
    face: layer(heavyFace, [0, 0], [0.29, 0.86], [0.76, 0.91], [1, 0]),
  }),
  expressionCue('trying_to_rally', 'Lift chin, slump, then look up', 'Lift the chin, sag forward with eyes down, then slowly return the gaze.', 'Signature', [0.69, 0.98], 2860, [disappointed, leftOut], {
    head: layer({ bones: { head: [22, -2, 4], neck: [7, 0, 0] } },
      [0, 0], [0.18, 0.71], [0.36, -0.18], [0.59, 1], [0.72, 0.86], [0.91, 0.07], [1, 0]),
    torso: layer({ bones: { spine: [15, 0, 0], chest: [14, 0, 0], leftShoulder: [-6, 0, -7], rightShoulder: [-6, 0, 7] } },
      [0, 0], [0.23, 0.64], [0.41, 0.26], [0.61, 1], [0.75, 0.85], [0.92, 0.11], [1, 0]),
    gaze: layer({ gaze: [0.08, -0.47] },
      [0, 0], [0.21, 0.91], [0.36, 0.27], [0.59, 1], [0.76, 0.82], [0.92, 0], [1, 0]),
    face: layer(heavyFace, [0, 0], [0.25, 0.7], [0.39, 0.41], [0.60, 1], [0.76, 0.81], [0.95, 0.21], [1, 0]),
  }),
];
