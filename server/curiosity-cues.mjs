import { expressionCue, layer } from './expression-cues.mjs';

// Curious moves, regrouped under Curiosity.
const consequence = 'curiosity.unexplored_consequence';
const reasoning = 'curiosity.wants_your_reasoning';

const attentive = { expressions: { relaxed: 0.24 }, morphs: { Fcl_BRW_Fun: 0.46 } };
const intrigued = { expressions: { surprised: 0.36, happy: 0.36 }, morphs: { Fcl_BRW_Surprised: 0.32 } };

const CURIOUS_CUES = [
  expressionCue('inquisitive_tilt', 'Inquisitive tilt', 'Tilt toward the speaker when a detail deserves a closer listen.', 'Quiet', [0.46, 0.67], 1250, [reasoning], {
    head: layer({ bones: { head: [-4, 5, -17], neck: [0, 0, -5] } },
      [0, 0], [0.27, 1], [0.72, 0.92], [1, 0]),
    face: layer(attentive, [0, 0], [0.29, 0.84], [0.70, 0.72], [1, 0]),
  }, ['open_palm']),
  expressionCue('sideways_study', 'Glance down to one side', 'Look slightly down and to one side, with the head following the eyes.', 'Quiet', [0.47, 0.68], 1410, [consequence, reasoning], {
    gaze: layer({ gaze: [0.92, -0.15] }, [0, 0], [0.18, 1], [0.63, 0.90], [0.90, 0], [1, 0]),
    head: layer({ bones: { head: [5, 12, 5], neck: [0, 5, 2] } },
      [0, 0], [0.10, 0.03], [0.35, 0.82], [0.62, 0.78], [1, 0]),
  }, ['small_smile']),
  expressionCue('listening_lean', 'Lean forward and hold', 'Lean forward at the chest and hold while keeping the chin up.', 'Quiet', [0.46, 0.68], 1740, [reasoning], {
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
  expressionCue('following_nods', 'Two light nods', 'Give two nods, with a smaller second beat and a relaxed face.', 'Conversational', [0.53, 0.75], 1530, [reasoning], {
    head: layer({ bones: { head: [17, -2, 2], neck: [5, 0, 0] } },
      [0, 0], [0.22, 1], [0.41, 0.02], [0.58, 0.73], [0.80, 0.06], [1, 0]),
    face: layer(attentive, [0, 0], [0.19, 0.74], [0.70, 0.70], [1, 0]),
  }, ['lean_in']),
  expressionCue('follow_that_thought', 'Look aside and sweep one hand', 'Lead with the eyes and one hand as the head turns, then bring the gaze back.', 'Conversational', [0.57, 0.80], 1640, [consequence], {
    gaze: layer({ gaze: [-0.86, 0.17] }, [0, 0], [0.21, 0.91], [0.44, 1], [0.64, -0.19], [0.80, 0], [1, 0]),
    head: layer({ bones: { head: [-6, -14, -4], neck: [-2, -4, 0] } },
      [0, 0], [0.16, 0.46], [0.38, 1], [0.63, -0.26], [0.83, 0], [1, 0]),
    arms: layer({ bones: { rightUpperArm: [-29, -8, -34], rightLowerArm: [-9, 39, 12], rightHand: [-11, 0, -18] } },
      [0, 0], [0.19, 0], [0.38, 1], [0.56, 0.78], [0.72, 0.21], [1, 0]),
  }, ['small_smile']),
  expressionCue('keen_interest', 'Lean in wide-eyed', 'Lean in with lifted brows and wide eyes, then settle.', 'Big', [0.72, 0.95], 1480, [consequence], {
    face: layer(intrigued, [0, 0], [0.19, 1], [0.40, 0.88], [0.75, 0.72], [1, 0]),
    torso: layer({ bones: { spine: [18, 0, 0], chest: [16, 0, 0], leftShoulder: [3, 0, 5], rightShoulder: [3, 0, -5] } },
      [0, 0], [0.28, 1], [0.62, 0.89], [0.78, 0.69], [1, 0]),
    head: layer({ bones: { head: [-12, 3, -3], neck: [-6, 0, 0] } },
      [0, 0], [0.24, 1], [0.68, 0.74], [1, 0]),
  }),
  expressionCue('tell_me_more', 'Lean in with both hands open', 'Bring both open hands forward and lean in with bright eyes.', 'Big', [0.72, 0.96], 1710, [reasoning, consequence], {
    arms: layer({ bones: {
      leftUpperArm: [-32, 13, 34], leftLowerArm: [-12, -47, 5], leftHand: [14, 0, 14],
      rightUpperArm: [-32, -13, -34], rightLowerArm: [-12, 47, -5], rightHand: [14, 0, -14],
    } }, [0, 0], [0.31, 1], [0.58, 0.90], [0.77, 0.67], [1, 0]),
    torso: layer({ bones: { spine: [10, 0, 0], chest: [8, 0, 0] } },
      [0, 0], [0.26, 0.93], [0.64, 0.79], [1, 0]),
    face: layer(intrigued, [0, 0], [0.24, 0.83], [0.68, 0.80], [1, 0]),
  }),
  expressionCue('connecting_the_dots', 'Glance aside, lean in, and nod', 'Study something off to one side, return the gaze, then lean in and nod.', 'Signature', [0.69, 0.97], 2520, [consequence, reasoning], {
    gaze: layer({ gaze: [0.71, -0.27] },
      [0, 0], [0.17, 1], [0.43, 0.91], [0.55, -0.11], [0.72, 0], [1, 0]),
    head: layer({ bones: { head: [15, 8, 5], neck: [3, 2, 0] } },
      [0, 0], [0.20, 0.68], [0.40, 0.59], [0.55, -0.20], [0.69, 0.85], [0.83, 0.18], [1, 0]),
    torso: layer({ bones: { spine: [14, 0, 0], chest: [11, 0, 0] } },
      [0, 0], [0.42, 0], [0.65, 1], [0.79, 0.85], [1, 0]),
    face: layer(intrigued, [0, 0], [0.31, 0.13], [0.46, 0.17], [0.59, 1], [0.76, 0.85], [1, 0]),
  }),
];

// Confused moves, regrouped under Curiosity.
const missed = 'curiosity.missed_reference';
const incompatible = 'curiosity.incompatible_claims';

const squint = { morphs: { Fcl_EYE_Close: 0.52, Fcl_BRW_Angry: 0.38, Fcl_MTH_Down: 0.23 } };
const uncertain = { morphs: { Fcl_BRW_Surprised: 0.32, Fcl_MTH_Small: 0.52 } };
const questioningHands = { bones: {
  leftUpperArm: [-23, 11, 34], leftLowerArm: [-10, -43, 8], leftHand: [9, 0, 13],
  rightUpperArm: [-23, -11, -34], rightLowerArm: [-10, 43, -8], rightHand: [9, 0, -13],
} };

const CONFUSED_CUES = [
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

export const CURIOSITY_CUES = [...CURIOUS_CUES, ...CONFUSED_CUES];
