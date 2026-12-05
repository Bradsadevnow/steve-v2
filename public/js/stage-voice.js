import { AudioLipSync } from './lip-sync.js';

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
    this.lipSync = null;
    this.previewUrl = null;

    this.audio.addEventListener('ended', () => {
      if (this.previewUrl) {
        this.stopPreview();
        return;
      }
      this.playing = false;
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
      source.connect(analyser).connect(this.context.destination);
      this.lipSync = new AudioLipSync(analyser, this.context.sampleRate);
    }
    await this.context.resume();
  }

  async toggle() {
    if (this.enabled) {
      this.setEnabled(false);
      this.requestEnabled(false);
      return;
    }
    if (!this.connected || !this.available) return;
    try {
      await this.prepareAudio();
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
    if (this.previewUrl) this.stopPreview();
    else this.clearPlayer();
  }

  clearPlayer() {
    this.playbackId++;
    this.pending = null;
    this.playing = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.lipSync?.reset();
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
    if ((!this.previewUrl && !this.playing) || this.context?.state !== 'running'
      || this.audio.paused || this.audio.ended || this.audio.readyState < 2) return null;
    return this.lipSync?.read(this.audio.currentTime) ?? null;
  }
}
