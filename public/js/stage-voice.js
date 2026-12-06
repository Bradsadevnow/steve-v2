import { AudioLipSync } from './lip-sync.js';

const LEAD_SECONDS = 0.06;      // a little cushion before the first chunk of a phrase
const REJECTED_LIMIT = 32;
const QUIET_GRACE_MS = 650;      // a short pause between phrases is not the end of speech
// Steve's voice comes out quiet; boost what reaches the speakers. Lip sync listens before the boost,
// so his mouth moves the same, and a limiter catches loud peaks like laughs instead of letting them crackle.
const OUTPUT_GAIN = 2.5;
const MUTED_KEY = 'steve.stageVoice.muted';   // set only when someone mutes Steve on purpose

const storedMute = () => { try { return localStorage.getItem(MUTED_KEY) === '1'; } catch { return false; } };
const rememberMute = muted => { try { muted ? localStorage.setItem(MUTED_KEY, '1') : localStorage.removeItem(MUTED_KEY); } catch { /* private mode */ } };

export class StageVoice {
  constructor(button, audio, report, setEnabled, sendReport = () => {}) {
    this.sendReport = sendReport;
    this.stream = null;
    this.rejected = new Set();
    this.button = button;
    this.report = report;
    this.requestEnabled = setEnabled;
    this.connected = false;
    this.available = false;
    this.enabled = false;
    this.audio = audio;
    this.pending = null;
    this.playing = false;
    this.playbackId = 0;
    this.context = null;
    this.lipSync = null;
    this.previewUrl = null;
    /** Called with true when Steve's voice becomes audible and false once it has gone quiet. */
    this.onSound = null;
    /** Called with (turnId, sentence) the moment a sentence of a streamed reply becomes audible. */
    this.onSentence = null;
    this.sounding = false;
    this.soundTimer = null;
    this.quietTimer = null;

    this.audio.addEventListener('playing', () => {
      if (!this.previewUrl && this.playing) this.setSounding(true);
    });
    this.audio.addEventListener('ended', () => {
      if (this.previewUrl) {
        this.stopPreview();
        return;
      }
      this.playing = false;
      if (!this.pending) this.setSounding(false);
      void this.playNext();
    });
    this.audio.addEventListener('error', () => {
      if (this.previewUrl) {
        this.stopPreview();
        this.report('Could not play that audio clip.', 'error', false);
      } else if (this.playing) this.failPlayback();
    });
    button.addEventListener('click', () => this.toggle());
  }

  async prepareAudio() {
    if (!this.context) {
      this.context = new AudioContext();
      const source = this.context.createMediaElementSource(this.audio);
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      const boost = this.context.createGain();
      boost.gain.value = OUTPUT_GAIN;
      const limiter = this.context.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.15;
      source.connect(analyser).connect(boost).connect(limiter).connect(this.context.destination);
      // Streamed speech joins the same analyser, so lip sync follows it too.
      this.streamBus = this.context.createGain();
      this.streamBus.connect(analyser);
      this.lipSync = new AudioLipSync(analyser, this.context.sampleRate);
    }
    await this.context.resume();
  }

  async toggle() {
    if (this.enabled) {
      rememberMute(true);
      this.setEnabled(false);
      this.requestEnabled(false);
      return;
    }
    if (!this.connected || !this.available) return;
    rememberMute(false);
    try {
      await this.prepareAudio();
      this.requestEnabled(true);
    } catch {
      this.report('Could not enable stage audio.', 'error', false);
    }
  }

  /**
   * Audio is on by default. The stage claims Steve's voice when it loads, unless it was muted on purpose
   * or another stage already has it. Browsers only allow sound after a click or key press on the page,
   * so if this one says no, the first click or key anywhere turns it on.
   */
  async autoEnable() {
    if (this.enabled || this.autoPending || storedMute() || !this.connected || !this.available) return;
    this.autoPending = true;
    try {
      await this.prepareAudioQuietly();
      if (this.context?.state === 'running') {
        this.requestEnabled(true);
        return;
      }
      this.button.textContent = 'Click anywhere for Steve’s voice';
      if (this.unlockArmed) return;
      this.unlockArmed = true;
      const unlock = async event => {
        // The button does its own thing on click.
        if (this.button.contains(event.target)) return;
        this.unlockArmed = false;
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
        if (this.enabled || storedMute() || !this.connected || !this.available) return;
        try {
          await this.prepareAudio();
          this.requestEnabled(true);
        } catch {
          this.report('Could not enable stage audio.', 'error', false);
        }
      };
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('keydown', unlock, true);
    } finally {
      this.autoPending = false;
    }
  }

  /** Like prepareAudio, but doesn't wait forever when the browser holds audio until a click. */
  async prepareAudioQuietly() {
    try {
      await Promise.race([this.prepareAudio(), new Promise(resolve => setTimeout(resolve, 300))]);
    } catch {
      // Left suspended; the first click will start it.
    }
  }

  setConnected(connected) {
    this.connected = connected;
    this.setEnabled(connected && this.enabled);
  }

  setState({ available, enabled, stageReady }) {
    this.available = available === true;
    this.setEnabled(this.available && enabled === true);
    // Nobody has Steve's voice yet: take it.
    if (this.available && !this.enabled && stageReady !== true) void this.autoEnable();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.button.hidden = !this.available;
    this.button.disabled = !this.connected || !this.available;
    this.button.textContent = enabled ? 'Mute Steve' : 'Enable Steve audio';
    this.button.classList.toggle('voice-enabled', enabled);
    this.button.setAttribute('aria-pressed', String(enabled));
    if (!enabled) this.clear();
  }

  clear() {
    if (this.stream) this.stopStream(this.stream.turnId);
    if (this.previewUrl) this.stopPreview();
    else this.clearPlayer();
  }

  /** One chunk of a streamed phrase. Chunks from a stopped turn are refused, even if already in flight. */
  streamChunk({ turnId, seq, sentence, rate, pcm }) {
    if (!this.enabled || !this.context || this.rejected.has(turnId)) return;
    if (this.stream && this.stream.turnId !== turnId) this.stopStream(this.stream.turnId);
    this.stream ??= { turnId, nextTime: 0, phrases: new Map(), sentences: new Set(), timers: [] };
    const bytes = Uint8Array.from(atob(pcm), char => char.charCodeAt(0));
    const ints = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
    if (!ints.length) return;
    const buffer = this.context.createBuffer(1, ints.length, rate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < ints.length; i++) channel[i] = ints[i] / 32768;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.streamBus);
    const at = Math.max(this.stream.nextTime, this.context.currentTime + LEAD_SECONDS);
    source.start(at);
    this.soundAt(at);
    this.stream.nextTime = at + buffer.duration;
    let phrase = this.stream.phrases.get(seq);
    if (!phrase) {
      phrase = { seq, startTime: at, endTime: 0, sources: [], finished: false, reported: false };
      this.stream.phrases.set(seq, phrase);
      if (Number.isInteger(sentence) && !this.stream.sentences.has(sentence)) {
        this.stream.sentences.add(sentence);
        const wait = Math.max(0, at - this.context.currentTime) * 1000;
        this.stream.timers.push(setTimeout(() => this.onSentence?.(turnId, sentence), wait));
      }
    }
    phrase.sources.push(source);
    phrase.endTime = this.stream.nextTime;
    source.onended = () => {
      if (this.stream?.turnId !== turnId) return;
      if (phrase.finished && source === phrase.sources.at(-1)) this.reportPhrase(turnId, phrase, true);
      this.checkQuiet();
    };
  }

  setSounding(sounding) {
    clearTimeout(this.quietTimer);
    this.quietTimer = null;
    if (!sounding) {
      clearTimeout(this.soundTimer);
      this.soundTimer = null;
    }
    if (this.sounding === sounding) return;
    this.sounding = sounding;
    this.onSound?.(sounding);
  }

  /** Audio is scheduled to start at a context time: report it audible when it actually is. */
  soundAt(at) {
    clearTimeout(this.quietTimer);
    this.quietTimer = null;
    if (this.sounding || this.soundTimer) return;
    const wait = Math.max(0, at - this.context.currentTime) * 1000;
    this.soundTimer = setTimeout(() => {
      this.soundTimer = null;
      this.setSounding(true);
    }, wait);
  }

  /** A source ended. If nothing else is queued, call it quiet after a short grace for the next phrase. */
  checkQuiet() {
    if (!this.stream || this.quietTimer) return;
    if (this.context.currentTime < this.stream.nextTime - 0.02) return;
    this.quietTimer = setTimeout(() => {
      this.quietTimer = null;
      if (this.stream && this.context.currentTime < this.stream.nextTime - 0.02) return;
      this.setSounding(false);
    }, QUIET_GRACE_MS);
  }

  /** The engine finished a phrase. Report it as played once the stage has actually played its last sample. */
  streamPhraseEnd({ turnId, seq }) {
    const phrase = this.stream?.turnId === turnId ? this.stream.phrases.get(seq) : null;
    if (!phrase) return;
    phrase.finished = true;
    if (this.context.currentTime >= phrase.endTime) this.reportPhrase(turnId, phrase, true);
  }

  reportPhrase(turnId, phrase, complete) {
    if (phrase.reported) return;
    phrase.reported = true;
    this.sendReport({ type: 'voice_played', turnId, seq: phrase.seq, complete });
  }

  /** Stop playing a turn now and refuse anything else it sends. Phrases already started count as cut off. */
  stopStream(turnId) {
    this.rejected.add(turnId);
    if (this.rejected.size > REJECTED_LIMIT) this.rejected.delete(this.rejected.values().next().value);
    if (this.stream?.turnId !== turnId) return;
    const now = this.context?.currentTime ?? 0;
    for (const timer of this.stream.timers) clearTimeout(timer);
    for (const phrase of this.stream.phrases.values()) {
      for (const source of phrase.sources) {
        try { source.stop(); } catch { /* already stopped */ }
      }
      if (phrase.startTime <= now && !phrase.reported) this.reportPhrase(turnId, phrase, phrase.finished && now >= phrase.endTime);
    }
    this.stream = null;
    this.lipSync?.reset();
    this.setSounding(false);
  }

  clearPlayer() {
    this.playbackId++;
    this.pending = null;
    this.playing = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.lipSync?.reset();
    this.setSounding(false);
  }

  async playPreview(file) {
    if (this.enabled) throw new Error('Mute live stage audio before previewing a clip.');
    this.stopPreview();
    const url = URL.createObjectURL(file);
    this.previewUrl = url;
    try {
      await this.prepareAudio();
      if (this.previewUrl !== url) return;
      this.lipSync.reset();
      this.audio.src = url;
      await this.audio.play();
    } catch (error) {
      if (this.previewUrl !== url) return;
      this.stopPreview();
      throw error;
    }
  }

  stopPreview() {
    if (!this.previewUrl) return;
    const url = this.previewUrl;
    this.previewUrl = null;
    this.clearPlayer();
    URL.revokeObjectURL(url);
  }

  enqueue(url) {
    if (!this.enabled || !/^\/api\/stage-voice\/[0-9a-f-]+\.wav$/.test(url)) return;
    this.pending = url;
    void this.playNext();
  }

  async playNext() {
    if (!this.enabled || this.playing || !this.pending) return;
    const id = ++this.playbackId;
    this.audio.src = this.pending;
    this.pending = null;
    this.playing = true;
    this.lipSync?.reset();
    try {
      await this.audio.play();
    } catch {
      if (id === this.playbackId && this.playing) this.failPlayback();
    }
  }

  failPlayback() {
    this.setEnabled(false);
    this.requestEnabled(false);
    this.report('Could not play Steve’s voice. Enable audio to try again.', 'error', false);
  }

  mouthShapes() {
    if (this.stream && this.context?.state === 'running' && this.context.currentTime < this.stream.nextTime) {
      return this.lipSync?.read(this.context.currentTime) ?? null;
    }
    if ((!this.previewUrl && !this.playing) || this.context?.state !== 'running'
      || this.audio.paused || this.audio.ended || this.audio.readyState < 2) return null;
    return this.lipSync?.read(this.audio.currentTime) ?? null;
  }
}
