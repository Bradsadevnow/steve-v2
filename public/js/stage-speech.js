// Keeps Steve's onstage speech bubble compact above his head, paging longer
// replies into short chunks and fading the bubble out after a reading window
// (waiting until stage voice finishes speaking when audio is active).

/** Split text into readable chunks of at most `maxChars`, preferring sentence and word boundaries. */
export function splitSpeechChunks(text, maxChars = 140) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const limit = Math.max(24, Number(maxChars) || 140);
  if (clean.length <= limit) return [clean];

  const sentences = clean.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const chunks = [];
  let current = '';

  const pushWrapped = (piece) => {
    const words = piece.split(' ');
    let line = '';
    for (const word of words) {
      if (!word) continue;
      if (word.length > limit) {
        if (line) { chunks.push(line); line = ''; }
        for (let i = 0; i < word.length; i += limit) {
          chunks.push(word.slice(i, i + limit));
        }
        continue;
      }
      const next = line ? `${line} ${word}` : word;
      if (next.length <= limit) {
        line = next;
      } else {
        if (line) chunks.push(line);
        line = word;
      }
    }
    if (line) chunks.push(line);
  };

  for (const sentence of sentences) {
    if (sentence.length > limit) {
      if (current) { chunks.push(current); current = ''; }
      pushWrapped(sentence);
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= limit) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Reading-time hold duration in ms for one speech bubble chunk. */
export function speechHoldMs(chunk) {
  const len = String(chunk ?? '').length;
  return Math.min(7500, Math.max(3600, 1800 + len * 42));
}

export class StageSpeechBubble {
  constructor(element, {
    maxChars = 140,
    fadeMs = 450,
    postVoiceMs = 2400,
    setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimer = (id) => globalThis.clearTimeout(id),
    onHidden = null,
  } = {}) {
    // Told the key of a reply once its bubble is gone (faded out, cleared, or replaced by the next one).
    this.onHidden = onHidden;
    this.el = element;
    this.maxChars = maxChars;
    this.fadeMs = fadeMs;
    this.postVoiceMs = postVoiceMs;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.currentKey = null;
    this.chunks = [];
    this.index = 0;
    this.speaking = false;
    this.pendingFade = false;
    this.timer = null;
    this.fadeTimer = null;
  }

  show(text, { key, speaking } = {}) {
    if (!this.el) return;
    const clean = String(text ?? '').trim();
    if (!clean) {
      this.clear();
      return;
    }
    const resolvedKey = key ?? clean;
    if (resolvedKey === this.currentKey) return;

    this._stopTimers();
    this._hidden();
    this.currentKey = resolvedKey;
    if (typeof speaking === 'boolean') this.speaking = speaking;
    this.pendingFade = false;
    this.chunks = splitSpeechChunks(clean, this.maxChars);
    this.index = 0;

    this.el.classList.remove('fading');
    this.el.textContent = this.chunks[0] || '';
    this.el.hidden = false;
    this.timer = this.setTimer(() => this._step(), speechHoldMs(this.chunks[0]));
  }

  setSpeaking(sounding) {
    this.speaking = Boolean(sounding);
    if (!this.speaking && this.pendingFade) {
      this.pendingFade = false;
      this.clearTimer(this.timer);
      this.timer = this.setTimer(() => this._startFade(), this.postVoiceMs);
    }
  }

  clear() {
    this._stopTimers();
    this._hidden();
    this.currentKey = null;
    this.chunks = [];
    this.index = 0;
    this.pendingFade = false;
    if (!this.el) return;
    this.el.textContent = '';
    this.el.classList.remove('fading');
    this.el.hidden = true;
  }

  _hidden() {
    // Once per reply: a faded bubble keeps its key (so refreshes don't re-pop it) but has already said it's gone.
    if (this.currentKey == null || this.hiddenKey === this.currentKey) return;
    this.hiddenKey = this.currentKey;
    this.onHidden?.(this.currentKey);
  }

  _stopTimers() {
    if (this.timer !== null) { this.clearTimer(this.timer); this.timer = null; }
    if (this.fadeTimer !== null) { this.clearTimer(this.fadeTimer); this.fadeTimer = null; }
  }

  _step() {
    this.timer = null;
    if (this.index + 1 < this.chunks.length) {
      this.index += 1;
      this.el.textContent = this.chunks[this.index];
      this.timer = this.setTimer(() => this._step(), speechHoldMs(this.chunks[this.index]));
      return;
    }
    if (this.speaking) {
      this.pendingFade = true;
      return;
    }
    this._startFade();
  }

  _startFade() {
    if (!this.el) return;
    this.el.classList.add('fading');
    this.fadeTimer = this.setTimer(() => {
      this.fadeTimer = null;
      if (!this.el) return;
      this.el.hidden = true;
      this.el.classList.remove('fading');
      this._hidden();
    }, this.fadeMs);
  }
}
