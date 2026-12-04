export class StageVoice {
  constructor(button, audio, report, setEnabled) {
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
    this.analyser = null;
    this.samples = null;

    this.audio.addEventListener('ended', () => {
      this.playing = false;
      void this.playNext();
    });
    this.audio.addEventListener('error', () => {
      if (this.playing) this.failPlayback();
    });
    button.addEventListener('click', () => this.toggle());
  }

  async toggle() {
    if (this.enabled) {
      this.setEnabled(false);
      this.requestEnabled(false);
      return;
    }
    if (!this.connected || !this.available) return;
    try {
      if (!this.context) {
        this.context = new AudioContext();
        const source = this.context.createMediaElementSource(this.audio);
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = 256;
        this.samples = new Float32Array(this.analyser.fftSize);
        source.connect(this.analyser).connect(this.context.destination);
      }
      await this.context.resume();
      this.requestEnabled(true);
    } catch {
      this.report('Could not enable stage audio.', 'error', false);
    }
  }

  setConnected(connected) {
    this.connected = connected;
    this.setEnabled(connected && this.enabled);
  }

  setState({ available, enabled }) {
    this.available = available === true;
    this.setEnabled(this.available && enabled === true);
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
    this.playbackId++;
    this.pending = null;
    this.playing = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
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

  mouthLevel() {
    if (!this.analyser || this.context.state !== 'running' || !this.playing || this.audio.paused) return null;
    this.analyser.getFloatTimeDomainData(this.samples);
    let power = 0;
    for (const sample of this.samples) power += sample * sample;
    const rms = Math.sqrt(power / this.samples.length);
    return Math.min(0.92, Math.max(0, (rms - 0.012) * 4.5));
  }
}
