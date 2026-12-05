// Approximate vowel shapes using the energy around the first two formants.
// These are broad targets across speakers, rather than a phoneme recognizer.
const VOWELS = [
  { shape: 'aa', first: 730, second: 1200, amount: 1 },
  { shape: 'ih', first: 310, second: 2250, amount: 0.8 },
  { shape: 'ou', first: 300, second: 850, amount: 0.86 },
  { shape: 'ee', first: 510, second: 1930, amount: 0.88 },
  { shape: 'oh', first: 470, second: 990, amount: 0.93 },
];
export const MOUTH_SHAPES = VOWELS.map(vowel => vowel.shape);

function bandLevel(spectrum, hzPerBin, frequency, width) {
  const start = Math.max(1, Math.round((frequency - width) / hzPerBin));
  const end = Math.min(spectrum.length - 1, Math.round((frequency + width) / hzPerBin));
  let total = 0;
  let weights = 0;
  for (let i = start; i <= end; i++) {
    const weight = Math.max(0.15, 1 - Math.abs(i * hzPerBin - frequency) / width);
    total += Math.max(-96, spectrum[i]) * weight;
    weights += weight;
  }
  return weights ? total / weights : -96;
}

export class AudioLipSync {
  constructor(analyser, sampleRate) {
    this.analyser = analyser;
    this.hzPerBin = sampleRate / analyser.fftSize;
    this.samples = new Float32Array(analyser.fftSize);
    this.recentStart = Math.max(0, this.samples.length - Math.round(sampleRate * 0.012));
    this.spectrum = new Float32Array(analyser.frequencyBinCount);
    this.scores = new Float32Array(VOWELS.length);
    this.weights = Object.fromEntries(MOUTH_SHAPES.map(shape => [shape, 0]));
    this.reset();
  }

  reset() {
    this.lastRead = -Infinity;
    for (const shape of MOUTH_SHAPES) this.weights[shape] = 0;
  }

  read(seconds) {
    const interval = seconds - this.lastRead;
    if (interval >= 0 && interval < 0.025) return this.weights;
    this.lastRead = seconds;
    this.analyser.getFloatTimeDomainData(this.samples);
    let power = 0;
    for (let index = this.recentStart; index < this.samples.length; index++) power += this.samples[index] ** 2;
    const rms = Math.sqrt(power / (this.samples.length - this.recentStart));
    const opening = Math.min(0.86, Math.max(0, (rms - 0.012) * 6.5));
    if (!opening) {
      for (const shape of MOUTH_SHAPES) this.weights[shape] = 0;
      return this.weights;
    }

    this.analyser.getFloatFrequencyData(this.spectrum);
    let highest = -Infinity;
    for (const [index, { first, second }] of VOWELS.entries()) {
      const low = bandLevel(this.spectrum, this.hzPerBin, first, 105);
      const high = bandLevel(this.spectrum, this.hzPerBin, second, 185);
      this.scores[index] = low * 0.46 + high * 0.54;
      highest = Math.max(highest, this.scores[index]);
    }
    let total = 0;
    for (let i = 0; i < this.scores.length; i++) {
      this.scores[i] = Math.exp((this.scores[i] - highest) / 5);
      total += this.scores[i];
    }
    for (let i = 0; i < VOWELS.length; i++) {
      const { shape, amount } = VOWELS[i];
      this.weights[shape] = opening * amount * this.scores[i] / total;
    }
    return this.weights;
  }
}
