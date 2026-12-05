function fromBaseline(delta, negativeRange, positiveRange) {
  const range = delta < 0 ? negativeRange : positiveRange;
  return Math.max(-1, Math.min(1, delta / range));
}

export class AffectPosture {
  constructor() {
    this.frame = {
      spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
      leftShoulder: [0, 0, 0], rightShoulder: [0, 0, 0],
      leftUpperArm: [0, 0, 0], rightUpperArm: [0, 0, 0],
    };
  }

  sample({ outlook, energy, edge }) {
    // The stage supplies each value as an offset from Steve's baseline.
    const openness = fromBaseline(outlook, 1.25, 0.75);
    const readiness = fromBaseline(energy, 0.35, 0.65);
    const tension = Math.max(-0.08, Math.min(1, edge / 0.95));
    const frame = this.frame;

    frame.spine[0] = -2.7 * openness + 2.1 * readiness;
    frame.chest[0] = -5.1 * openness - 2.5 * readiness + 1.6 * tension;
    frame.neck[0] = -0.8 * openness - 1.3 * readiness + 0.8 * tension;
    frame.head[0] = -1.8 * openness - 0.7 * readiness + 2.4 * tension;

    const shoulderSet = 3.2 * openness - 2.1 * tension;
    const shoulderLift = 4.5 * tension + 0.8 * readiness;
    const armSpace = Math.max(-3.2, Math.min(3.2, 2.6 * openness + 1.1 * readiness - 2.1 * tension));
    frame.leftShoulder[1] = shoulderSet;
    frame.rightShoulder[1] = -shoulderSet;
    frame.leftShoulder[2] = shoulderLift;
    frame.rightShoulder[2] = -shoulderLift;
    frame.leftUpperArm[2] = armSpace;
    frame.rightUpperArm[2] = -armSpace;
    return frame;
  }
}
