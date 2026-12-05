import { expressionCue, layer } from './expression-cues.mjs';

const missed = 'confused.missed_reference';
const incompatible = 'confused.incompatible_claims';

const squint = { morphs: { Fcl_EYE_Close: 0.52, Fcl_BRW_Angry: 0.38, Fcl_MTH_Down: 0.23 } };
const uncertain = { morphs: { Fcl_BRW_Surprised: 0.32, Fcl_MTH_Small: 0.52 } };
const questioningHands = { bones: {
  leftUpperArm: [-23, 11, 34], leftLowerArm: [-10, -43, 8], leftHand: [9, 0, 13],
  rightUpperArm: [-23, -11, -34], rightLowerArm: [-10, 43, -8], rightHand: [9, 0, -13],
} };

export const CONFUSED_CUES = [
  expressionCue('confused_squint', 'Squint and frown', 'Narrow the eyes, pull in the brows, and lower the corners of the mouth.', 'Quiet', [0.48, 0.72], 1080, [incompatible, missed], {
    face: layer(squint, [0, 0], [0.23, 1], [0.70, 0.93], [1, 0]),
  }, ['side_eye']),
  expressionCue('uncertain_tilt', 'Head tilt with raised brows', 'Tip the head and pause with raised brows and a small open mouth.', 'Quiet', [0.48, 0.70], 1290, [missed], {
    head: layer({ bones: { head: [5, -4, 21], neck: [3, 0, 6] } },
      [0, 0], [0.29, 1], [0.70, 0.94], [1, 0]),
    face: layer(uncertain, [0, 0], [0.23, 0.61], [0.51, 0.86], [0.74, 0.71], [1, 0]),
  }, ['open_palm']),
  expressionCue('processing_blink', 'Double blink with chin dip', 'Blink twice while dipping the chin, then look ahead again.', 'Quiet', [0.48, 0.72], 1270, [missed], {
    face: layer({ morphs: { Fcl_EYE_Close: 1, Fcl_MTH_Small: 0.25 } },
      [0, 0], [0.21, 0], [0.31, 1], [0.43, 0], [0.57, 1], [0.69, 0], [1, 0]),
    head: layer({ bones: { head: [10, 0, 1], neck: [3, 0, 0] } },
      [0, 0], [0.22, 0.60], [0.54, 0.88], [0.72, 0.42], [1, 0]),
  }),
  expressionCue('looking_between', 'Look from side to side', 'Look to one side, turn across to the other, and hold a puzzled face.', 'Conversational', [0.55, 0.81], 1620, [incompatible], {
    gaze: layer({ gaze: [-1.04, 0.05] }, [0, 0], [0.17, 1], [0.34, 0.85], [0.53, -1], [0.73, -0.76], [1, 0]),
    head: layer({ bones: { head: [1, -16, -5], neck: [0, -5, 0] } },
      [0, 0], [0.24, 0.85], [0.37, 0.73], [0.60, -1], [0.76, -0.8], [1, 0]),
    face: layer(uncertain, [0, 0], [0.22, 0.68], [0.66, 0.76], [1, 0]),
  }, ['open_palm']),
  expressionCue('questioning_palm', 'One palm up', 'Turn one palm up with a slight head tilt and raised brows.', 'Conversational', [0.56, 0.80], 1470, [incompatible, missed], {
    arms: layer({ bones: { rightUpperArm: [-25, -10, -30], rightLowerArm: [-9, 49, 11], rightHand: [17, 0, -17] } },
      [0, 0], [0.31, 1], [0.71, 0.85], [1, 0]),
    head: layer({ bones: { head: [4, -5, 13], neck: [0, 0, 4] } },
      [0, 0], [0.17, 0.53], [0.38, 1], [0.71, 0.80], [1, 0]),
    face: layer(uncertain, [0, 0], [0.24, 0.83], [0.68, 0.71], [1, 0]),
  }),
  expressionCue('trying_to_parse', 'Look down and mark a beat', 'Look down with a squint and trace a small beat with one hand before looking up.', 'Conversational', [0.56, 0.82], 1740, [incompatible, missed], {
    gaze: layer({ gaze: [0.39, -0.38] }, [0, 0], [0.23, 1], [0.61, 0.75], [0.81, -0.10], [1, 0]),
    head: layer({ bones: { head: [15, 3, -5], neck: [6, 0, -2] } },
      [0, 0], [0.22, 0.89], [0.51, 0.71], [0.65, 1], [1, 0]),
    arms: layer({ bones: { rightUpperArm: [-17, -8, -17], rightLowerArm: [-8, 38, 14], rightHand: [14, 0, -11] } },
      [0, 0], [0.25, 0.01], [0.42, 0.87], [0.51, 0.26], [0.65, 0.70], [0.81, 0.12], [1, 0]),
    face: layer(squint, [0, 0], [0.22, 0.66], [0.70, 0.88], [1, 0]),
  }),
  expressionCue('confused_shrug', 'Two-handed shrug', 'Lift both shoulders and spread the hands with a slight head tilt.', 'Big', [0.73, 1], 1620, [missed, incompatible], {
    arms: layer(questioningHands, [0, 0], [0.28, 1], [0.65, 0.89], [1, 0]),
    torso: layer({ bones: { leftShoulder: [13, 0, 12], rightShoulder: [13, 0, -12], chest: [-7, 0, 0] } },
      [0, 0], [0.30, 1], [0.66, 0.88], [1, 0]),
    head: layer({ bones: { head: [2, 0, -10], neck: [0, 0, -4] } }, [0, 0], [0.25, 0.86], [0.63, 0.77], [1, 0]),
    face: layer(uncertain, [0, 0], [0.24, 1], [0.68, 0.90], [1, 0]),
  }),
  expressionCue('hold_on_reset', 'Pull back and pulse both palms', 'Pull the chest back, pulse both raised palms, and shake the head briefly.', 'Big', [0.73, 0.98], 1850, [incompatible], {
    arms: layer({ bones: {
      leftUpperArm: [-34, 16, 41], leftLowerArm: [-13, -38, 13], leftHand: [-15, 4, 13],
      rightUpperArm: [-34, -16, -41], rightLowerArm: [-13, 38, -13], rightHand: [-15, -4, -13],
    } }, [0, 0], [0.25, 1], [0.44, 0.52], [0.57, 1], [0.74, 0.77], [1, 0]),
    torso: layer({ bones: { spine: [-10, 0, 0], chest: [-13, 0, 0] } },
      [0, 0], [0.23, 1], [0.50, 0.61], [0.65, 0.49], [1, 0]),
    head: layer({ bones: { head: [5, 16, 2] } }, [0, 0], [0.22, 0.80], [0.43, -0.73], [0.62, 0.38], [1, 0]),
    face: layer(squint, [0, 0], [0.22, 0.86], [0.63, 0.92], [1, 0]),
  }),
  expressionCue('lost_the_plot', 'Glance, drop the gesture, then shrug', 'Look to the side, start and abandon a hand gesture, then lift both shoulders and hands.', 'Signature', [0.72, 1], 2630, [missed, incompatible], {
    gaze: layer({ gaze: [-0.78, -0.14] },
      [0, 0], [0.15, 1], [0.30, 0.80], [0.41, -0.64], [0.56, -0.33], [0.70, 0], [1, 0]),
    head: layer({ bones: { head: [10, -12, 9], neck: [3, -5, 1] } },
      [0, 0], [0.23, 0.83], [0.41, -0.45], [0.53, 0.25], [0.68, 0.75], [0.82, 0.83], [1, 0]),
    arms: layer(questioningHands, [0, 0], [0.29, 0], [0.46, 0.53], [0.58, 0.08], [0.72, 1], [0.83, 0.93], [1, 0]),
    torso: layer({ bones: { leftShoulder: [15, 0, 10], rightShoulder: [15, 0, -10], chest: [-8, 0, 0] } },
      [0, 0], [0.57, 0], [0.73, 1], [0.85, 0.89], [1, 0]),
    face: layer({ expressions: { oh: 0.21 }, morphs: { Fcl_BRW_Surprised: 0.53, Fcl_MTH_Small: 0.29 } },
      [0, 0], [0.20, 0.48], [0.44, 0.93], [0.57, 0.20], [0.75, 1], [0.84, 0.90], [1, 0]),
  }),
];
