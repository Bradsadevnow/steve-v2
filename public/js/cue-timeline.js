const REGIONS = ['face', 'gaze', 'head', 'arms', 'torso', 'brows'];
const RELEASE_MS = 180;

function beatWeight(beats, progress) {
  for (let index = 1; index < beats.length; index++) {
    const [end, to] = beats[index];
    if (progress > end) continue;
    const [start, from] = beats[index - 1];
    const t = (progress - start) / (end - start);
    return from + (to - from) * (t * t * (3 - 2 * t));
  }
  return 0;
}

export class CueTimeline {
  constructor(report) {
    this.report = report;
    this.frame = Object.fromEntries(REGIONS.map(region => [region, null]));
    this.events = [];
    this.cues = [];
    this.id = null;
    this.lastFrameAt = 0;
    this.release = {};
  }

  /**
   * Plays a sequence. With an anchor, a cue that names a sentence waits for it: 'estimate' times each sentence
   * from sentenceStartsMs, and 'voice' waits for hear() as Steve's voice reaches it. `heard` lists sentences
   * of this turn already audible when the sequence arrived; earlier sentences have passed, so their cues are skipped.
   */
  play({ id, cues, anchor = null, turnId = null, sentenceStartsMs = [] }, startTime, heard = new Map()) {
    this.stop();
    this.id = id;
    this.startTime = startTime;
    this.anchor = anchor;
    this.turnId = turnId;
    this.anchors = new Map();
    if (anchor === 'estimate') this.estimate(sentenceStartsMs, startTime);
    this.sentenceStartsMs = sentenceStartsMs;
    const latest = anchor === 'voice' && heard.size ? Math.max(...heard.keys()) : 0;
    if (latest) this.anchors.set(latest, startTime);
    this.cues = cues.map(cue => ({
      ...cue,
      status: 'queued',
      tracks: (cue.regions ?? [cue.lane]).map(region => ({
        region, id: cue.id, weight: 0, override: 0, ...(cue.tracks?.[region] ?? { motion: cue.motion }),
      })),
    }));
    for (const cue of this.cues) if (cue.sentence < latest) this.skip(cue);
  }

  /** Steve's voice reached a sentence of this turn. */
  hear(turnId, sentence, now) {
    if (this.anchor !== 'voice' || turnId !== this.turnId || this.anchors.has(sentence)) return;
    this.anchors.set(sentence, now);
  }

  /** The voice fell back to a whole clip that starts now: time the sentences not yet heard from the estimates. */
  estimate(sentenceStartsMs, from) {
    this.anchor = 'estimate';
    sentenceStartsMs.forEach((ms, index) => {
      if (!this.anchors.has(index + 1)) this.anchors.set(index + 1, from + ms);
    });
  }

  /** Steve stopped talking: cues still waiting for a sentence will never get one. */
  abandon(turnId) {
    if (!this.id || this.anchor !== 'voice' || turnId !== this.turnId) return;
    for (const cue of this.cues) if (cue.status === 'queued' && cue.sentence && !this.anchors.has(cue.sentence)) this.skip(cue);
  }

  skip(cue) {
    cue.status = 'skipped';
    this.events.push({ id: this.id, index: cue.index, status: 'skipped' });
  }

  /** When a cue's clock starts, or undefined while it still waits for its sentence. */
  baseTime(cue) {
    return this.anchor && cue.sentence ? this.anchors.get(cue.sentence) : this.startTime;
  }

  stop(id = this.id) {
    if (!id || id !== this.id) return;
    for (const region of REGIONS) {
      const track = this.frame[region];
      if (track?.override) {
        this.release[region] = { ...track, from: track.weight, overrideFrom: track.override, at: this.lastFrameAt };
      }
    }
    this.id = null;
    this.cues = [];
    this.events.length = 0;
  }

  sample(now) {
    this.lastFrameAt = now;
    const frame = this.frame;
    for (const region of REGIONS) {
      frame[region] = null;
      const track = this.release[region];
      if (!track) continue;
      const remaining = 1 - (now - track.at) / RELEASE_MS;
      if (remaining <= 0) delete this.release[region];
      else {
        track.weight = track.from * remaining;
        track.override = track.overrideFrom * remaining;
        frame[region] = track;
      }
    }
    if (!this.id) return frame;

    let pending = false;
    for (const cue of this.cues) {
      if (cue.status === 'played' || cue.status === 'skipped') continue;
      const base = this.baseTime(cue);
      if (base === undefined) {
        pending = true;
        continue;
      }
      const age = now - base - cue.startMs;
      if (age >= cue.durationMs) {
        cue.status = cue.status === 'playing' ? 'played' : 'skipped';
        this.events.push({ id: this.id, index: cue.index, status: cue.status });
        continue;
      }
      pending = true;
      if (age <= 0) continue;
      if (cue.status === 'queued') {
        cue.status = 'playing';
        this.events.push({ id: this.id, index: cue.index, status: 'playing' });
      }
      const fraction = Math.min(age / 170, (cue.durationMs - age) / 230, 1);
      const override = fraction * fraction * (3 - 2 * fraction);
      for (const track of cue.tracks) {
        const strength = track.beats ? beatWeight(track.beats, age / cue.durationMs) : override;
        track.weight = strength * cue.intensity;
        track.override = override;
        frame[track.region] = track;
      }
    }
    if (!pending) {
      this.id = null;
      this.cues = [];
    }
    return frame;
  }

  afterRender() {
    for (const event of this.events) this.report(event);
    this.events.length = 0;
  }
}
