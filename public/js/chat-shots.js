// Screenshots for Steve: paste or drop an image into Chat, or press 📸 to grab a frame from a window you share.
// The image goes with the next message only; it lives in this page and is never saved.

// Keep in step with SHOT_MARKER in server/screenshot.mjs: how a turn with a screenshot is saved.
export const SHOT_MARKER = '📸 (shared a screenshot)';

/** Fits an image in 1280×720, or 720×1280 when it's tall (phone screenshots of posts stay readable). */
export function fitShot(width, height) {
  const tall = height > width;
  const [maxW, maxH] = tall ? [720, 1280] : [1280, 720];
  const scale = Math.min(1, maxW / width, maxH / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The text a screenshot turn is saved as, so its thumbnail can find it again after the chat redraws. */
export const shotTurnText = text => (String(text || '').trim() ? `${SHOT_MARKER} ${String(text).trim()}` : SHOT_MARKER);

export class ChatShots {
  constructor(document, { input, dropZone, tray, captureButton, onChange = () => {}, mediaDevices = globalThis.navigator?.mediaDevices } = {}) {
    Object.assign(this, { document, input, dropZone, tray, captureButton, onChange, mediaDevices });
    this.pending = null;
    this.stream = null;
    this.video = null;
    this.seen = new Map(); // saved turn text → thumbnail, for this page's chat bubbles
    input?.addEventListener('paste', event => {
      const file = [...(event.clipboardData?.items || [])].find(item => item.type.startsWith('image/'))?.getAsFile();
      if (!file) return;
      event.preventDefault();
      void this.attach(file);
    });
    dropZone?.addEventListener('dragover', event => {
      if ([...(event.dataTransfer?.items || [])].some(item => item.type.startsWith('image/'))) {
        event.preventDefault();
        dropZone.classList.add('is-dropping');
      }
    });
    dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('is-dropping'));
    dropZone?.addEventListener('drop', event => {
      dropZone.classList.remove('is-dropping');
      const file = [...(event.dataTransfer?.files || [])].find(item => item.type.startsWith('image/'));
      if (!file) return;
      event.preventDefault();
      void this.attach(file);
    });
    captureButton?.addEventListener('click', () => void this.capture());
    this.render();
  }

  /** Shrinks an image to Steve's size and holds it for the next message. */
  async attach(source) {
    const bitmap = source instanceof Blob ? await createImageBitmap(source) : source;
    const width = bitmap.videoWidth || bitmap.width;
    const height = bitmap.videoHeight || bitmap.height;
    const size = fitShot(width, height);
    const canvas = this.document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close?.();
    this.pending = { data: canvas.toDataURL('image/jpeg', 0.85), ...size };
    this.render();
    this.onChange(this.pending);
    this.input?.focus();
  }

  /** The first press asks which window to share; each press after that grabs one frame from it. */
  async capture() {
    try {
      if (!this.stream) {
        this.stream = await this.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
        const track = this.stream.getVideoTracks()[0];
        track.addEventListener('ended', () => this.stopWatching());
        this.video = this.document.createElement('video');
        this.video.muted = true;
        this.video.srcObject = this.stream;
        await this.video.play();
        this.render();
      }
      await this.attach(this.video);
    } catch {
      // Cancelled the picker, or the window went away: nothing to attach.
      if (this.stream && !this.stream.active) this.stopWatching();
    }
  }

  stopWatching() {
    for (const track of this.stream?.getTracks() || []) track.stop();
    this.stream = null;
    this.video = null;
    this.render();
  }

  /** Takes the held screenshot for a message being sent. */
  take(message) {
    const shot = this.pending;
    if (!shot) return null;
    this.seen.set(shotTurnText(message), shot.data);
    this.pending = null;
    this.render();
    this.onChange(null);
    return shot;
  }

  /** Puts a screenshot back after a send fails, so nothing is lost. */
  restore(shot) {
    if (!shot || this.pending) return;
    this.pending = shot;
    this.render();
    this.onChange(shot);
  }

  clear() {
    this.pending = null;
    this.render();
    this.onChange(null);
  }

  thumbnailFor(content) {
    return this.seen.get(String(content || '')) || null;
  }

  render() {
    if (!this.tray) return;
    this.tray.innerHTML = '';
    const watching = this.stream?.getVideoTracks?.()[0];
    if (this.captureButton) {
      this.captureButton.classList.toggle('is-watching', Boolean(watching));
      this.captureButton.title = watching ? `Grab a frame from “${watching.label || 'the shared window'}”` : 'Share a window, then grab a frame for Steve';
    }
    if (this.pending) {
      const chip = this.document.createElement('div');
      chip.className = 'shot-chip';
      const img = this.document.createElement('img');
      img.src = this.pending.data;
      img.alt = 'Screenshot for Steve';
      const remove = this.document.createElement('button');
      remove.type = 'button';
      remove.className = 'shot-remove';
      remove.textContent = '✕';
      remove.title = 'Don’t send this screenshot';
      remove.addEventListener('click', () => this.clear());
      chip.append(img, remove);
      this.tray.append(chip);
    }
    if (watching) {
      const chip = this.document.createElement('div');
      chip.className = 'shot-watching';
      chip.textContent = `📸 Watching: ${watching.label || 'shared window'}`;
      const stop = this.document.createElement('button');
      stop.type = 'button';
      stop.className = 'shot-remove';
      stop.textContent = '✕';
      stop.title = 'Stop sharing';
      stop.addEventListener('click', () => this.stopWatching());
      chip.append(stop);
      this.tray.append(chip);
    }
    this.tray.hidden = !this.pending && !watching;
  }
}
