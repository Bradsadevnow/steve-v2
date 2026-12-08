import { expressionCue, layer } from './expression-cues.mjs';

// Annoyed moves, regrouped under Anger.
const repeating = 'anger.repeating_himself';
const goalposts = 'anger.goalposts_moved';

const glare = { morphs: { Fcl_BRW_Angry: 0.66, Fcl_EYE_Angry: 0.47, Fcl_MTH_Down: 0.24 } };
const lipsPressed = { morphs: { Fcl_MTH_Close: 0.75, Fcl_MTH_Down: 0.34, Fcl_BRW_Angry: 0.37 } };
const stopHand = { bones: { rightUpperArm: [-40, -9, -30], rightLowerArm: [-16, 38, 9], rightHand: [-19, 8, -10] } };

export const ANGER_CUES = [
  expressionCue('annoyed_stare', 'Chin down and glare', 'Lower the chin, furrow the brow, and hold a direct stare.', 'Quiet', [0.50, 0.73], 1280, [goalposts], {
    face: layer(glare, [0, 0], [0.23, 1], [0.77, 0.95], [1, 0]),
    head: layer({ bones: { head: [9, 0, 0], neck: [3, 0, 0] } }, [0, 0], [0.30, 0.84], [0.77, 0.76], [1, 0]),
  }, ['palm_down']),
  expressionCue('tight_lipped', 'Press lips together', 'Press the lips, furrow the brow, and briefly tense the shoulders.', 'Quiet', [0.50, 0.72], 1230, [repeating, goalposts], {
    face: layer(lipsPressed, [0, 0], [0.22, 1], [0.74, 0.94], [1, 0]),
    torso: layer({ bones: { chest: [-6, 0, 0], leftShoulder: [5, 0, 9], rightShoulder: [5, 0, -9] } },
      [0, 0], [0.32, 0.82], [0.72, 0.76], [1, 0]),
  }, ['side_eye']),
  expressionCue('slow_side_eye', 'Side-eye', 'Slide the eyes sideways, counterturn the head slightly, and hold a glare.', 'Quiet', [0.49, 0.74], 1470, [goalposts], {
    gaze: layer({ gaze: [-1.03, 0.01] }, [0, 0], [0.27, 1], [0.74, 0.98], [1, 0]),
    head: layer({ bones: { head: [6, 8, -3], neck: [0, 2, 0] } }, [0, 0], [0.34, 0.82], [0.74, 0.79], [1, 0]),
    face: layer(glare, [0, 0], [0.30, 0.78], [0.75, 0.70], [1, 0]),
  }),
  expressionCue('impatient_beat', 'Two palm-down beats', 'Make two short palm-down beats with one hand and a small head dip.', 'Conversational', [0.56, 0.80], 1300, [repeating], {
    arms: layer({ bones: { rightUpperArm: [-31, -7, -25], rightLowerArm: [-14, 47, 5], rightHand: [13, 0, 11] } },
      [0, 0], [0.23, 1], [0.40, 0.19], [0.58, 0.92], [0.76, 0.12], [1, 0]),
    head: layer({ bones: { head: [11, 0, -3], neck: [4, 0, 0] } },
      [0, 0], [0.24, 0.74], [0.41, 0.12], [0.59, 0.64], [0.78, 0.04], [1, 0]),
  }, ['furrow']),
  expressionCue('here_we_go_again', 'Look up and away', 'Lift the gaze and chin off to one side while pressing the lips.', 'Conversational', [0.55, 0.81], 1580, [repeating], {
    gaze: layer({ gaze: [0.46, 0.48] }, [0, 0], [0.24, 1], [0.43, 0.91], [0.63, -0.20], [0.83, 0], [1, 0]),
    head: layer({ bones: { head: [-12, 11, 7], neck: [-3, 4, 2] } },
      [0, 0], [0.17, 0.32], [0.40, 1], [0.63, 0.55], [1, 0]),
    face: layer(lipsPressed, [0, 0], [0.22, 0.84], [0.66, 0.86], [1, 0]),
  }, ['palm_down']),
  expressionCue('firm_no', 'Head shake with glare', 'Shake the head side to side while holding a glare.', 'Conversational', [0.58, 0.82], 1420, [goalposts], {
    head: layer({ bones: { head: [4, 23, 0], neck: [1, 6, 0] } },
      [0, 0], [0.19, 1], [0.41, -1], [0.60, 0.67], [0.76, -0.19], [1, 0]),
    face: layer(glare, [0, 0], [0.22, 0.77], [0.72, 0.62], [1, 0]),
  }, ['palm_down']),
  expressionCue('enough_gesture', 'Lean in with one firm palm', 'Lean forward and give one firm palm beat while glaring.', 'Big', [0.73, 0.98], 1570, [repeating, goalposts], {
    arms: layer(stopHand, [0, 0], [0.24, 1], [0.65, 0.92], [1, 0]),
    torso: layer({ bones: { spine: [15, 0, 0], chest: [9, 0, 0] } },
      [0, 0], [0.28, 1], [0.72, 0.76], [1, 0]),
    face: layer(glare, [0, 0], [0.22, 0.96], [0.72, 0.91], [1, 0]),
  }),
  expressionCue('fed_up_turn', 'Turn away and pull back', 'Pull the chest back, then turn the head and gaze away with lips pressed.', 'Big', [0.73, 0.98], 1830, [repeating], {
    torso: layer({ bones: { spine: [-12, 15, 2], chest: [-10, 14, 1], leftShoulder: [8, 0, 9], rightShoulder: [8, 0, -9] } },
      [0, 0], [0.33, 1], [0.69, 0.93], [1, 0]),
    head: layer({ bones: { head: [1, 22, 7], neck: [0, 9, 2] } },
      [0, 0], [0.35, 1], [0.65, 0.84], [1, 0]),
    gaze: layer({ gaze: [0.82, -0.21] }, [0, 0], [0.22, 1], [0.58, 0.87], [0.79, 0.30], [1, 0]),
    face: layer(lipsPressed, [0, 0], [0.29, 0.88], [0.70, 0.81], [1, 0]),
  }),
  expressionCue('last_straw', 'Hold a glare, then push a palm forward', 'Hold a lowered-chin glare, pause, then lean in with one palm.', 'Signature', [0.72, 1], 2410, [repeating, goalposts], {
    face: layer(glare, [0, 0], [0.18, 0.52], [0.43, 0.67], [0.58, 1], [0.79, 0.92], [1, 0]),
    head: layer({ bones: { head: [14, 0, -3], neck: [4, 0, 0] } },
      [0, 0], [0.23, 0.38], [0.45, 0.43], [0.60, 1], [0.73, 0.54], [1, 0]),
    arms: layer(stopHand, [0, 0], [0.44, 0], [0.57, 1], [0.72, 0.85], [0.86, 0.42], [1, 0]),
    torso: layer({ bones: { spine: [16, 0, 0], chest: [11, 0, 0] } },
      [0, 0], [0.43, 0], [0.58, 1], [0.72, 0.67], [1, 0]),
  }),
];
