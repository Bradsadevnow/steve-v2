import { expressionCue, layer } from './expression-cues.mjs';

const pleased = 'happy.pleased_you_agreed';
const relieved = 'happy.relieved_it_worked';

const warmSmile = { expressions: { happy: 0.76 }, morphs: { Fcl_BRW_Joy: 0.36 } };
const relief = { expressions: { happy: 0.62, relaxed: 0.38 }, morphs: { Fcl_EYE_Close: 0.35 } };
const brightSmile = { expressions: { happy: 0.94, aa: 0.17 }, morphs: { Fcl_BRW_Joy: 0.42 } };
const raiseRightArm = { bones: { rightUpperArm: [-37, -8, -38], rightLowerArm: [-15, 54, -17], rightHand: [11, 0, -13] } };
const raiseBothArms = { bones: {
  leftUpperArm: [-34, 9, 39], leftLowerArm: [-13, -54, 18], leftHand: [11, 0, 12],
  rightUpperArm: [-34, -9, -39], rightLowerArm: [-13, 54, -18], rightHand: [11, 0, -12],
} };

export const HAPPY_CUES = [
  expressionCue('pleased_smile', 'Pleased smile', 'Give a warm acknowledgment when something lands well.', 'Quiet', [0.43, 0.65], 1050, [pleased, relieved], {
    face: layer(warmSmile, [0, 0], [0.24, 1], [0.72, 0.92], [1, 0]),
  }, ['satisfied_nod']),
  expressionCue('relieved_release', 'Relieved release', 'Let the tension go when something finally works.', 'Quiet', [0.46, 0.69], 1550, [relieved], {
    torso: layer({ bones: { chest: [-15, 0, 0], leftShoulder: [8, 0, 9], rightShoulder: [8, 0, -9] } },
      [0, 0], [0.22, 0.78], [0.40, 0.62], [0.60, -1], [0.78, -0.64], [1, 0]),
    face: layer(relief, [0, 0], [0.24, 0.25], [0.53, 1], [0.74, 0.65], [1, 0]),
  }, ['side_eye']),
  expressionCue('proud_lift', 'Proud lift', 'Lift the chin a little after earning the win.', 'Quiet', [0.45, 0.69], 1150, [pleased], {
    head: layer({ bones: { head: [-13, 1, -2], neck: [-6, 0, 0] } }, [0, 0], [0.29, 1], [0.67, 0.93], [1, 0]),
    face: layer(warmSmile, [0, 0], [0.28, 0.72], [0.51, 1], [0.73, 0.88], [1, 0]),
  }, ['open_palm']),
  expressionCue('grateful_bow', 'Grateful bow', 'Acknowledge a thoughtful gesture with a short appreciative bow.', 'Conversational', [0.54, 0.77], 1350, [pleased, relieved], {
    head: layer({ bones: { head: [20, 0, 0], neck: [7, 0, 0] } }, [0, 0], [0.33, 1], [0.54, 0.82], [1, 0]),
    torso: layer({ bones: { spine: [12, 0, 0], chest: [8, 0, 0] } }, [0, 0], [0.40, 1], [0.63, 0.80], [1, 0]),
    face: layer(warmSmile, [0, 0], [0.23, 0.62], [0.62, 1], [0.79, 0.72], [1, 0]),
  }),
  expressionCue('eager_lean', 'Eager lean', 'Lean toward the host when good news opens up something fun.', 'Conversational', [0.54, 0.78], 1350, [pleased], {
    torso: layer({ bones: { spine: [13, 0, 0], chest: [13, 0, 0] } }, [0, 0], [0.25, 1], [0.69, 0.94], [1, 0]),
    head: layer({ bones: { head: [-9, 4, -5], neck: [-5, 0, 0] } }, [0, 0], [0.18, 0.68], [0.42, 1], [0.71, 0.87], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.19, 1], [0.73, 0.72], [1, 0]),
  }, ['open_palm']),
  expressionCue('small_win', 'Small win', 'Give a quick one-arm yes after a small success.', 'Conversational', [0.56, 0.80], 1150, [pleased, relieved], {
    arms: layer(raiseRightArm, [0, 0], [0.23, 1], [0.48, 0.72], [0.66, 0.79], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.24, 1], [0.65, 0.77], [1, 0]),
  }, ['satisfied_nod']),
  expressionCue('open_celebration', 'Open celebration', 'Throw both arms wide for a shared win.', 'Big', [0.76, 1], 1650, [pleased], {
    arms: layer({ bones: {
      leftUpperArm: [-18, -10, 67], leftLowerArm: [-4, -17, 10], leftHand: [8, 0, 9],
      rightUpperArm: [-18, 10, -67], rightLowerArm: [-4, 17, -10], rightHand: [8, 0, -9],
    } }, [0, 0], [0.23, 1], [0.49, 0.91], [0.72, 0.84], [1, 0]),
    torso: layer({ bones: { chest: [-13, 0, 0], leftShoulder: [-8, 0, 6], rightShoulder: [-8, 0, -6] } },
      [0, 0], [0.27, 1], [0.65, 0.74], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.20, 1], [0.74, 0.9], [1, 0]),
  }),
  expressionCue('double_pump', 'Double pump', 'Celebrate twice when the payoff earns an extra beat.', 'Big', [0.76, 1], 1750, [pleased, relieved], {
    arms: layer(raiseBothArms, [0, 0], [0.22, 1], [0.39, 0.40], [0.56, 0.96], [0.73, 0.43], [1, 0]),
    torso: layer({ bones: { spine: [7, 0, 0], chest: [-10, 0, 0], leftShoulder: [7, 0, 6], rightShoulder: [7, 0, -6] } },
      [0, 0], [0.24, 1], [0.42, 0.21], [0.58, 0.86], [0.76, 0.20], [1, 0]),
    face: layer(brightSmile, [0, 0], [0.24, 1], [0.42, 0.63], [0.58, 0.96], [0.78, 0.62], [1, 0]),
  }),
  expressionCue('playing_it_cool', 'Playing it cool', 'Check who saw the win, sneak in a small celebration, then square up as if it was routine.', 'Signature', [0.72, 1], 2520, [pleased], {
    gaze: layer({ gaze: [0.83, 0.04] }, [0, 0], [0.20, 1], [0.36, 0.87], [0.50, 0], [1, 0]),
    head: layer({ bones: { head: [-12, 10, -5], neck: [-4, 3, 0] } },
      [0, 0], [0.22, 0.60], [0.40, 0.15], [0.61, 0.12], [0.79, 1], [0.91, 0.67], [1, 0]),
    arms: layer(raiseRightArm, [0, 0], [0.43, 0], [0.56, 0.85], [0.70, 0], [1, 0]),
    face: layer(warmSmile, [0, 0], [0.29, 0.24], [0.48, 0.23], [0.58, 1], [0.76, 0.77], [1, 0]),
  }),
];
