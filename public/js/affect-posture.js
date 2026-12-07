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

  sample({
    outlook = 0,
    energy = 0,
    edge = 0,
    joy = 0,
    sadness = 0,
    anger = 0,
    anxiety = 0,
    excitement = 0,
    curiosity = 0,
  }) {
    // The stage supplies each value as an offset from Steve's baseline.
    const openness = fromBaseline(outlook, 1.25, 0.75);
    const readiness = fromBaseline(energy, 0.35, 0.65);
    const tension = Math.max(-0.08, Math.min(1, edge / 0.95));
    const curious = Math.max(-0.5, Math.min(1, curiosity));
    const sad = Math.max(0, Math.min(1, sadness));
    const angry = Math.max(0, Math.min(1, anger));
    const anxious = Math.max(0, Math.min(1, anxiety));
    const excited = Math.max(0, Math.min(1, excitement));
    const frame = this.frame;

    frame.spine[0] = -2.7 * openness + 2.1 * readiness + 4.5 * excited - 2.5 * sad;
    frame.chest[0] = -5.1 * openness - 2.5 * readiness + 1.6 * tension + 5.8 * sad;
    frame.neck[0] = -0.8 * openness - 1.3 * readiness + 0.8 * tension + 4.2 * sad;
    frame.neck[1] = 4.5 * curious;
    frame.head[0] = -1.8 * openness - 0.7 * readiness + 2.4 * tension + 9.2 * sad - 3.2 * excited;
    frame.head[1] = 4.0 * curious;
    frame.head[2] = 9.2 * curious - 4.2 * anxious;

    const shoulderSet = 3.2 * openness - 2.1 * tension - 3.6 * sad + 2.2 * Math.max(0, joy);
    const shoulderLift = 4.5 * tension + 0.8 * readiness + 6.5 * angry + 4.2 * anxious - 3.0 * sad;
    const armSpace = Math.max(-4.5, Math.min(4.5, 2.6 * openness + 1.1 * readiness - 2.1 * tension - 2.4 * sad));
    frame.leftShoulder[1] = shoulderSet;
    frame.rightShoulder[1] = -shoulderSet;
    frame.leftShoulder[2] = shoulderLift;
    frame.rightShoulder[2] = -shoulderLift;
    frame.leftUpperArm[2] = armSpace;
    frame.rightUpperArm[2] = -armSpace;
    return frame;
  }
}
