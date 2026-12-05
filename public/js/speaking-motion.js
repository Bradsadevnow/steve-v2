// Tempo is in beats per second. The other values are rotations in degrees.
const PROFILES = new Map(Object.entries({
  neutral:   { tempo: 0.48, nod: 1.8, tilt: 0.6,  lean: 0.5,  hands: 5 },
  happy:     { tempo: 0.53, nod: 2.4, tilt: -0.9, lean: 1.2,  hands: 7 },
  amused:    { tempo: 0.55, nod: 2.8, tilt: 2.2,  lean: -0.8, hands: 6 },
  surprised: { tempo: 0.52, nod: 3.2, tilt: 0.5,  lean: -2,   hands: 7 },
  curious:   { tempo: 0.42, nod: 1.9, tilt: -2,   lean: 2.3,  hands: 4.5 },
  confused:  { tempo: 0.43, nod: 1.4, tilt: 3,    lean: -0.5, hands: 4 },
  annoyed:   { tempo: 0.48, nod: 2.1, tilt: -0.3, lean: 1,    hands: 2.8 },
  nervous:   { tempo: 0.58, nod: 1.5, tilt: -0.7, lean: -1.2, hands: 2.5 },
  sad:       { tempo: 0.34, nod: 1.1, tilt: 1,    lean: 1.7,  hands: 1.6 },
}));
const ATTACK_MS = 320;
const RELEASE_MS = 440;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = value => value * value * (3 - 2 * value);

function gesture(progress, start, rise, hold, finish) {
  const enter = smooth(clamp((progress - start) / (rise - start), 0, 1));
  const leave = smooth(clamp((finish - progress) / (finish - hold), 0, 1));
  return enter * leave;
}

export class SpeakingMotion {
  constructor() {
    this.startedAt = 0;
    this.endsAt = 0;
    this.frame = {
      chest: [0, 0, 0], head: [0, 0, 0],
      leftUpperArm: [0, 0, 0], rightUpperArm: [0, 0, 0],
      leftLowerArm: [0, 0, 0], rightLowerArm: [0, 0, 0],
      leftHand: [0, 0, 0], rightHand: [0, 0, 0],
    };
    this.bones = Object.keys(this.frame);
  }

  /** Pass open: true to keep moving until stop(); otherwise the motion eases out after durationMs. */
  start({ reaction, intensity, durationMs, open = false }, now) {
    if (!open && (!Number.isFinite(durationMs) || durationMs <= 0)) return;
    const active = this.sample(now, this.lastEnergy);
    this.previous = active ? this.bones.map(name => [...active[name]]) : null;
    this.profile = PROFILES.get(reaction) ?? PROFILES.get('neutral');
    this.strength = Number.isFinite(intensity) ? 0.5 + clamp(intensity, 1, 5) * 0.16 : 0.82;
    this.startedAt = now;
    this.endsAt = open ? Infinity : now + durationMs;
  }

  /** Keep the current motion going until stop(), or start an open-ended one if he has gone still. */
  sustain(delivery, now) {
    if (this.isActive(now) && this.endsAt - now > RELEASE_MS) this.endsAt = Infinity;
    else this.start({ ...delivery, open: true }, now);
  }

  isActive(now) {
    return now >= this.startedAt && now < this.endsAt;
  }

  stop(now) {
    this.endsAt = Math.min(this.endsAt, now + RELEASE_MS);
  }

  sample(now, energy) {
    if (now >= this.endsAt || now < this.startedAt) return null;
    this.lastEnergy = energy;
    const elapsed = now - this.startedAt;
    const attack = smooth(Math.min(elapsed / ATTACK_MS, 1));
    const ramp = smooth(Math.min((this.endsAt - now) / RELEASE_MS, 1));
    const strength = this.strength * ramp * clamp(1 + energy * 0.4, 0.75, 1.25);
    const { tempo, nod, tilt, lean, hands } = this.profile;
    const phrases = elapsed / 1000 * tempo;
    const phrase = Math.floor(phrases);
    const progress = phrases - phrase;
    const shift = Math.sin(phrases * 1.75);
    const nodBeat = gesture(progress, 0.25, 0.43, 0.47, 0.69) * (phrase % 2 ? 0.55 : 1);
    const handBeat = gesture(progress, 0.06, 0.29, 0.52, 0.86) * (phrase % 3 === 2 ? 0.35 : 1);
    const frame = this.frame;
    frame.chest[0] = (lean + shift * 0.6) * strength;
    frame.chest[1] = shift * 0.65 * strength;
    frame.head[0] = (nodBeat * nod - lean * 0.35) * strength;
    frame.head[1] = Math.sin(phrases * 1.3) * 0.9 * strength;
    frame.head[2] = (tilt + shift * 0.45) * strength;

    const hand = handBeat * hands * strength;
    const left = phrase % 3 === 1 ? hand : 0;
    const right = phrase % 3 === 1 ? 0 : hand;
    frame.leftUpperArm[0] = -left;
    frame.rightUpperArm[0] = -right;
    frame.leftUpperArm[2] = left * 0.28;
    frame.rightUpperArm[2] = -right * 0.28;
    frame.leftLowerArm[1] = -left * 0.85;
    frame.rightLowerArm[1] = right * 0.85;
    frame.leftHand[2] = -left * 0.3;
    frame.rightHand[2] = right * 0.3;
    if (attack < 1) {
      for (let i = 0; i < this.bones.length; i++) {
        const next = frame[this.bones[i]];
        for (let axis = 0; axis < 3; axis++) {
          next[axis] = (this.previous?.[i][axis] ?? 0) * (1 - attack) * ramp + next[axis] * attack;
        }
      }
    }
    return frame;
  }
}
