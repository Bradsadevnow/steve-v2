// Phase offsets are fractions of a cycle. Amplitudes are in degrees.
export const AMBIENT_CYCLES = {
  breathing: { periodMs: 4700, phase: 0.08, amplitude: 0.95 },
  torsoSway: { periodMs: 7300, phase: 0.31, amplitude: 1.15 },
  headDrift: { periodMs: 5900, phase: 0.58, amplitude: 1.25 },
  shoulders: { periodMs: 8300, phase: 0.77, amplitude: 0.75 },
};

export function sampleCycle(elapsedMs, { periodMs, phase, amplitude }, offset = 0) {
  return Math.sin((elapsedMs / periodMs + phase + offset) * 2 * Math.PI) * amplitude;
}

export class AmbientMotion {
  constructor(sceneStartedAt) {
    this.sceneStartedAt = sceneStartedAt;
    this.frame = {
      spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
      leftShoulder: [0, 0, 0], rightShoulder: [0, 0, 0],
    };
  }

  sample(now, { energy, edge }, weight, listening = 0) {
    const age = now - this.sceneStartedAt;
    const activation = (1 + energy * 0.55) * weight;
    const tension = Math.max(0, Math.min(1, edge));
    const stillness = 1 - tension * 0.68;
    const shoulderMotion = activation * (1 - tension * 0.55);
    const breath = sampleCycle(age, AMBIENT_CYCLES.breathing) * activation;
    const sway = sampleCycle(age, AMBIENT_CYCLES.torsoSway) * activation * stillness;
    const head = sampleCycle(age, AMBIENT_CYCLES.headDrift) * activation * stillness;
    const frame = this.frame;
    frame.spine[0] = breath * 0.42 + 1.7 * listening;
    frame.spine[2] = sway * 0.56;
    frame.chest[0] = breath + 3.8 * listening;
    frame.chest[1] = sway * 0.41;
    frame.chest[2] = sway * 0.25;
    frame.head[0] = sampleCycle(age, AMBIENT_CYCLES.headDrift, 0.25) * 0.42 * activation * stillness - 1.8 * listening;
    frame.head[1] = head;
    frame.head[2] = head * 0.25;
    frame.leftShoulder[2] = sampleCycle(age, AMBIENT_CYCLES.shoulders) * shoulderMotion;
    frame.rightShoulder[2] = -sampleCycle(age, AMBIENT_CYCLES.shoulders, 0.32) * shoulderMotion;
    return frame;
  }
}
