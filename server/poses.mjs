/**
 * Authoritative Pose & Behavior Catalog for Steve.
 *
 * Separation of concerns:
 * - Model-facing interface only knows `id` and `description` (Phase 2).
 * - Runtime knows the layered execution bundle: expressions, gaze, posture,
 *   optional VRMA clip, secondary motion, and lifecycle (sticky vs. impulse).
 */

const RELAXED_LEFT_FINGERS = {
  leftIndexProximal: [0, 0, -14],
  leftIndexIntermediate: [0, 0, -18],
  leftMiddleProximal: [0, 0, -18],
  leftMiddleIntermediate: [0, 0, -22],
  leftRingProximal: [0, 0, -22],
  leftRingIntermediate: [0, 0, -24],
  leftLittleProximal: [0, 0, -24],
  leftLittleIntermediate: [0, 0, -26],
};

const RELAXED_RIGHT_FINGERS = {
  rightIndexProximal: [0, 0, 14],
  rightIndexIntermediate: [0, 0, 18],
  rightMiddleProximal: [0, 0, 18],
  rightMiddleIntermediate: [0, 0, 22],
  rightRingProximal: [0, 0, 22],
  rightRingIntermediate: [0, 0, 24],
  rightLittleProximal: [0, 0, 24],
  rightLittleIntermediate: [0, 0, 26],
};

const THINKING_RIGHT_FINGERS = {
  rightIndexProximal: [0, 0, 18],
  rightIndexIntermediate: [0, 0, 28],
  rightMiddleProximal: [0, 0, 52],
  rightMiddleIntermediate: [0, 0, 68],
  rightRingProximal: [0, 0, 58],
  rightRingIntermediate: [0, 0, 72],
  rightLittleProximal: [0, 0, 62],
  rightLittleIntermediate: [0, 0, 74],
};

export const POSES = {
  neutral: {
    id: 'neutral',
    label: 'Neutral',
    description: 'Relaxed, idle, attentive.',
    lifecycle: 'sticky',
    transitionMs: 320,
    expressions: {
      relaxed: 0.1,
    },
    gaze: { x: 0, y: 0, z: 1.5 },
    vrma: '/animations/neutral.vrma',
    posture: {
      spine: [1, 0, 0],
      chest: [1, 0, 0],
      neck: [0, 0, 0],
      head: [0, 0, 0],
      leftShoulder: [0, 0, -2],
      leftUpperArm: [4, 2, -72],
      leftLowerArm: [0, -14, -4],
      leftHand: [0, 0, -6],
      rightShoulder: [0, 0, 2],
      rightUpperArm: [4, -2, 72],
      rightLowerArm: [0, 14, 4],
      rightHand: [0, 0, 6],
      ...RELAXED_LEFT_FINGERS,
      ...RELAXED_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.008,
      bobSpeed: 1.4,
      swayAmp: 1.2,
      swaySpeed: 0.7,
      headNodAmp: 1.0,
      headNodSpeed: 0.9,
      gestureAmp: 0,
      gestureSpeed: 0,
    },
    effects: {
      ambientGlitter: 0.14,
    },
  },

  happy: {
    id: 'happy',
    label: 'Happy',
    description: 'Smiling, warm, slight head tilt.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 280,
    expressions: {
      happy: 0.98,
    },
    gaze: { x: 0, y: 0.03, z: 1.5 },
    vrma: '/animations/happy.vrma',
    posture: {
      spine: [-2, 2, 0],
      chest: [-2, 3, 2],
      neck: [-2, 2, 4],
      head: [-3, 4, 8],
      leftShoulder: [0, 0, 2],
      leftUpperArm: [6, 4, -68],
      leftLowerArm: [-4, -24, -6],
      leftHand: [0, 0, -4],
      rightShoulder: [0, 0, -2],
      rightUpperArm: [6, -4, 68],
      rightLowerArm: [-4, 24, 6],
      rightHand: [0, 0, 4],
      ...RELAXED_LEFT_FINGERS,
      ...RELAXED_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.016,
      bobSpeed: 3.1,
      swayAmp: 2.8,
      swaySpeed: 1.8,
      headNodAmp: 2.2,
      headNodSpeed: 2.2,
      gestureAmp: 4.5,
      gestureSpeed: 2.2,
    },
    effects: {
      ambientGlitter: 1.0,
      sparkles: true,
      hearts: true,
      paws: true,
      burstOnEnter: 'fireworks_joy',
    },
  },

  thinking: {
    id: 'thinking',
    label: 'Thinking',
    description: 'Eyes upward, hand raised near chin.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 360,
    expressions: {},
    morphs: {
      Fcl_BRW_Sorrow: 0.22,
      Fcl_BRW_Surprised: 0.2,
      Fcl_EYE_Close: 0.14,
      Fcl_MTH_Small: 0.48,
      Fcl_MTH_Close: 0.35,
    },
    gaze: { x: 1.5, y: 2.2, z: 0.6 },
    vrma: '/animations/thinking.vrma',
    posture: {
      spine: [2, -4, -1],
      chest: [2, -5, -2],
      neck: [-4, -5, -4],
      head: [-6, -7, -6],
      leftShoulder: [0, 0, -2],
      leftUpperArm: [6, 4, -73],
      leftLowerArm: [0, -18, -4],
      leftHand: [0, 0, -5],
      rightShoulder: [4, 10, 6],
      rightUpperArm: [-46, 36, 46],
      rightLowerArm: [-12, 114, 10],
      rightHand: [26, 28, -28],
      ...RELAXED_LEFT_FINGERS,
      ...THINKING_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.005,
      bobSpeed: 1.0,
      swayAmp: 0.9,
      swaySpeed: 0.55,
      headNodAmp: 1.2,
      headNodSpeed: 0.7,
      gestureAmp: 1.2,
      gestureSpeed: 0.8,
    },
    effects: {
      ambientGlitter: 0.45,
      thoughtSparkles: true,
    },
  },

  confused: {
    id: 'confused',
    label: 'Confused',
    description: 'Puzzled head tilt and questioning expression.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 280,
    expressions: {},
    morphs: {
      Fcl_BRW_Surprised: 0.48,
      Fcl_BRW_Sorrow: 0.22,
      Fcl_EYE_Close_L: 0.26,
      Fcl_MTH_Small: 0.36,
      Fcl_MTH_Close: 0.36,
      Fcl_MTH_Down: 0.16,
    },
    gaze: { x: -0.75, y: 0.35, z: 1.2 },
    vrma: '/animations/confused.vrma',
    posture: {
      spine: [0, -3, 2],
      chest: [-1, -4, 3],
      neck: [2, 4, -8],
      head: [4, 6, -15],
      leftShoulder: [0, 0, 2],
      leftUpperArm: [2, 8, -64],
      leftLowerArm: [-10, -42, -12],
      leftHand: [12, 16, 18],
      rightShoulder: [0, 0, -2],
      rightUpperArm: [4, -4, 70],
      rightLowerArm: [0, 20, 4],
      rightHand: [0, 0, 6],
      ...RELAXED_LEFT_FINGERS,
      ...RELAXED_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.006,
      bobSpeed: 1.2,
      swayAmp: 1.4,
      swaySpeed: 0.8,
      headNodAmp: 1.5,
      headNodSpeed: 0.9,
      gestureAmp: 2.0,
      gestureSpeed: 1.1,
    },
    effects: {
      ambientGlitter: 0.35,
      confusedMarks: true,
    },
  },

  scared: {
    id: 'scared',
    label: 'Scared',
    description: 'Eyes squeezed shut, hands covering face like watching a horror movie.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 240,
    expressions: {},
    morphs: {
      Fcl_BRW_Sorrow: 0.75,
      Fcl_EYE_Close: 1.0,
      Fcl_EYE_Angry: 0.2,
      Fcl_MTH_Sorrow: 0.52,
      Fcl_MTH_Small: 0.44,
    },
    gaze: { x: 0, y: 0, z: 1.5 },
    vrma: '/animations/scared.vrma',
    posture: {
      spine: [4, 0, 0],
      chest: [5, 0, 0],
      neck: [3, 0, -2],
      head: [6, 2, -4],
      leftShoulder: [-2, -10, 4],
      leftUpperArm: [-46, -26, -46],
      leftLowerArm: [-12, -94, 0],
      leftHand: [0, 8, 6],
      rightShoulder: [-2, 10, -4],
      rightUpperArm: [-46, 26, 46],
      rightLowerArm: [-12, 94, 0],
      rightHand: [0, -8, -6],
      leftIndexProximal: [0, 0, -10],
      leftIndexIntermediate: [0, 0, -14],
      leftMiddleProximal: [0, 0, -12],
      leftMiddleIntermediate: [0, 0, -16],
      leftRingProximal: [0, 0, -14],
      leftRingIntermediate: [0, 0, -18],
      leftLittleProximal: [0, 0, -16],
      leftLittleIntermediate: [0, 0, -20],
      rightIndexProximal: [0, 0, 10],
      rightIndexIntermediate: [0, 0, 14],
      rightMiddleProximal: [0, 0, 12],
      rightMiddleIntermediate: [0, 0, 16],
      rightRingProximal: [0, 0, 14],
      rightRingIntermediate: [0, 0, 18],
      rightLittleProximal: [0, 0, 16],
      rightLittleIntermediate: [0, 0, 20],
    },
    motion: {
      bobAmp: 0.008,
      bobSpeed: 18,
      swayAmp: 2.2,
      swaySpeed: 14,
      headNodAmp: 2.0,
      headNodSpeed: 16,
      gestureAmp: 2.8,
      gestureSpeed: 18,
    },
    effects: {
      scaredDrops: true,
    },
  },

  excited: {
    id: 'excited',
    label: 'Excited',
    description: 'Wide eyes, upbeat energetic posture.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 220,
    expressions: {
      happy: 0.72,
      surprised: 0.42,
    },
    gaze: { x: 0, y: 0.04, z: 1.5 },
    vrma: '/animations/excited.vrma',
    posture: {
      spine: [-5, 0, 0],
      chest: [-6, 0, 0],
      neck: [-3, 0, 0],
      head: [-4, 0, 3],
      leftShoulder: [0, 0, 6],
      leftUpperArm: [-16, 14, -46],
      leftLowerArm: [-12, -64, -10],
      leftHand: [8, 12, 10],
      rightShoulder: [0, 0, -6],
      rightUpperArm: [-16, -14, 46],
      rightLowerArm: [-12, 64, 10],
      rightHand: [8, -12, -10],
      ...RELAXED_LEFT_FINGERS,
      ...RELAXED_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.018,
      bobSpeed: 3.4,
      swayAmp: 3.0,
      swaySpeed: 1.9,
      headNodAmp: 2.8,
      headNodSpeed: 2.4,
      gestureAmp: 6.5,
      gestureSpeed: 3.1,
    },
    effects: {
      ambientGlitter: 1.0,
      sparkles: true,
      hearts: true,
      paws: true,
      fireworksLoop: true,
      burstOnEnter: 'fireworks',
    },
  },

  speaking: {
    id: 'speaking',
    label: 'Speaking',
    description: 'Natural talking posture with conversational hand motion.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 240,
    expressions: {
      happy: 0.22,
      relaxed: 0.14,
    },
    gaze: { x: 0, y: 0.01, z: 1.5 },
    vrma: '/animations/speaking.vrma',
    posture: {
      spine: [-2, 2, 0],
      chest: [-2, 2, 0],
      neck: [0, -1, 0],
      head: [1, -1, 2],
      leftShoulder: [0, 0, 1],
      leftUpperArm: [-8, 10, -60],
      leftLowerArm: [-10, -48, -8],
      leftHand: [6, 10, 8],
      rightShoulder: [0, 0, -1],
      rightUpperArm: [-10, -12, 58],
      rightLowerArm: [-12, 54, 8],
      rightHand: [6, -10, -8],
      ...RELAXED_LEFT_FINGERS,
      ...RELAXED_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.01,
      bobSpeed: 2.1,
      swayAmp: 1.8,
      swaySpeed: 1.2,
      headNodAmp: 3.2,
      headNodSpeed: 2.7,
      gestureAmp: 5.5,
      gestureSpeed: 2.4,
    },
    effects: {
      ambientGlitter: 0.6,
      sparkles: true,
    },
  },

  laughing: {
    id: 'laughing',
    label: 'Laughing',
    description: 'Big laugh expression and movement, then returns to prior state.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 180,
    expressions: {
      happy: 1.0,
      aa: 0.52,
    },
    gaze: { x: 0, y: 0.16, z: 1.5 },
    vrma: '/animations/laughing.vrma',
    posture: {
      spine: [-8, 0, 0],
      chest: [-9, 0, 0],
      neck: [-6, 0, 2],
      head: [-11, 2, 5],
      leftShoulder: [0, 0, 5],
      leftUpperArm: [-12, 12, -52],
      leftLowerArm: [-10, -56, -8],
      leftHand: [4, 8, 6],
      rightShoulder: [0, 0, -5],
      rightUpperArm: [-12, -12, 52],
      rightLowerArm: [-10, 56, 8],
      rightHand: [4, -8, -6],
      ...RELAXED_LEFT_FINGERS,
      ...RELAXED_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.024,
      bobSpeed: 8.5,
      swayAmp: 2.4,
      swaySpeed: 2.2,
      headNodAmp: 5.0,
      headNodSpeed: 8.5,
      gestureAmp: 4.5,
      gestureSpeed: 5.0,
      laughBounce: true,
    },
    effects: {
      ambientGlitter: 0.9,
      sparkles: true,
      hearts: true,
      burstOnEnter: 'fireworks_joy',
    },
  },

  annoyed: {
    id: 'annoyed',
    label: 'Annoyed',
    description: 'Arms crossed, irritated brow, sharp side-eye glare, tight frown.',
    lifecycle: 'impulse',
    durationMs: 2600,
    transitionMs: 240,
    expressions: {},
    morphs: {
      Fcl_BRW_Angry: 0.56,
      Fcl_EYE_Angry: 0.55,
      Fcl_EYE_Close: 0.48,
      Fcl_MTH_Angry: 0.68,
      Fcl_MTH_Down: 0.48,
    },
    gaze: { x: -0.22, y: -0.02, z: 1.5 },
    vrma: '/animations/annoyed.vrma',
    posture: {
      spine: [-2, -4, 0],
      chest: [-3, -6, 0],
      neck: [1, 6, 3],
      head: [4, 8, 5],
      leftShoulder: [0, 8, -4],
      leftUpperArm: [-24, -18, -58],
      leftLowerArm: [-8, -96, -8],
      leftHand: [0, 10, 6],
      rightShoulder: [0, -8, 4],
      rightUpperArm: [-28, 18, 58],
      rightLowerArm: [-14, 96, 8],
      rightHand: [0, -10, -6],
      ...RELAXED_LEFT_FINGERS,
      ...RELAXED_RIGHT_FINGERS,
    },
    motion: {
      bobAmp: 0.005,
      bobSpeed: 2.4,
      swayAmp: 2.6,
      swaySpeed: 1.8,
      headNodAmp: 1.8,
      headNodSpeed: 2.2,
      gestureAmp: 1.4,
      gestureSpeed: 2.4,
    },
    effects: {
      annoyedMark: true,
    },
  },
};

export const POSE_IDS = Object.keys(POSES);

export function isValidPoseId(poseId) {
  return typeof poseId === 'string' && Object.prototype.hasOwnProperty.call(POSES, poseId);
}

export function isModelPoseId(poseId) {
  return poseId !== 'speaking' && isValidPoseId(poseId);
}

// The model sometimes answers with a reaction or mood word instead of a pose ID.
// Map those to the closest authored pose. A null target means there is no matching pose.
const POSE_ALIASES = {
  joy: 'happy', excitement: 'excited', curiosity: 'thinking', anger: 'annoyed', anxiety: 'scared', sadness: null,
  amused: 'happy', joyful: 'happy', glad: 'happy', warm: 'happy', pleased: 'happy', smiling: 'happy', smile: 'happy',
  curious: 'thinking', inquisitive: 'thinking', pondering: 'thinking', contemplative: 'thinking', thoughtful: 'thinking', skeptical: 'thinking',
  puzzled: 'confused', perplexed: 'confused',
  surprised: 'excited', shocked: 'excited', hyped: 'excited', energetic: 'excited', enthusiastic: 'excited',
  nervous: 'scared', anxious: 'scared', afraid: 'scared', fearful: 'scared', worried: 'scared',
  angry: 'annoyed', irritated: 'annoyed', frustrated: 'annoyed', grumpy: 'annoyed',
  laugh: 'laughing', laughter: 'laughing',
  sad: null, disappointed: null, idle: 'neutral', calm: 'neutral', relaxed: 'neutral',
};

/**
 * Resolve a model-proposed pose to a model pose ID. Returns { pose, mapped } or null when nothing fits.
 */
export function resolveModelPose(value) {
  if (typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase();
  if (isModelPoseId(clean)) return { pose: clean, mapped: clean !== value };
  for (const word of [clean, clean.split(/[\s_-]+/u)[0]]) {
    if (isModelPoseId(word)) return { pose: word, mapped: true };
    if (POSE_ALIASES[word]) return { pose: POSE_ALIASES[word], mapped: true };
  }
  return null;
}

/**
 * Minimal catalog meant for Phase 2 AI prompt injection.
 */
export function getModelFacingCatalog() {
  return POSE_IDS.filter(isModelPoseId).map((id) => ({
    id: POSES[id].id,
    description: POSES[id].description,
  }));
}
