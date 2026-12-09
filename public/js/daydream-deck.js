/** The Daydream deck under the Imagination constellation: draw a black card, pick a white one (or write your own),
 * and Steve daydreams it into a Dream Theater show. Talks to /api/daydream; the show plays through /api/dreams. */
const STEPS = {
  writing: 'Daydreaming the story…',
  scripting: 'Writing the show…',
  anchors: 'Painting new world art…',
  producing: 'Painting the pictures and recording his voice…',
  voicing: 'Recording his voice…',
  ready: 'Ready to play on stage!',
  needs_voice: 'The pictures are ready. Turn on his voice, then record it in Dreams.',
  failed: 'Couldn’t finish this daydream.',
};
const DONE = new Set(['ready', 'needs_voice', 'failed']);
// Rough share of the work each step stands for, for the progress bar.
const STEP_SHARE = { writing: 0.12, scripting: 0.25, anchors: 0.45, producing: 0.75, voicing: 0.9, ready: 1, needs_voice: 1 };

export class DaydreamDeck {
  constructor(document, { onChanged } = {}) {
    this.document = document;
    this.onChanged = onChanged || null;   // a daydream finished (or failed): the lists beside the constellation refresh
    const get = id => document.getElementById(id);
    this.root = get('daydream-deck');
    this.packEl = get('daydream-pack');
    this.drawBtn = get('daydream-draw');
    this.redrawBtn = get('daydream-redraw');
    this.stackBtn = get('daydream-stack');
    this.blackEl = get('daydream-black');
    this.blackArt = get('daydream-black-art');
    this.pickedEl = get('daydream-picked');
    this.goBtn = get('daydream-go');
    this.steveEl = get('daydream-steve');
    this.barEl = get('daydream-bar');
    this.playBtn = get('daydream-play');
    this.handEl = get('daydream-hand');
    this.customForm = get('daydream-custom-form');
    this.customInput = get('daydream-custom');
    this.messageEl = get('daydream-message');
    this.state = null;
    this.picked = '';
    this.busy = false;
    this.timer = null;
    if (!this.root) return;
    this.drawBtn?.addEventListener('click', () => this.deal());
    this.stackBtn?.addEventListener('click', () => this.deal());
    this.redrawBtn?.addEventListener('click', () => this.call('/api/daydream/redraw'));
    this.goBtn?.addEventListener('click', () => this.daydream());
    this.playBtn?.addEventListener('click', () => this.play());
    this.customForm?.addEventListener('submit', event => {
      event.preventDefault();
      const text = this.customInput?.value.trim();
      if (text) this.pick(text);
    });
    void this.refresh();
  }

  async call(url, body = {}, method = 'POST') {
    if (this.busy) return null;
    this.busy = true;
    this.render();
    try {
      const response = await fetch(url, method === 'GET' ? {} : {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'That didn’t work.');
      this.message('');
      if ('hand' in data) this.state = data;
      return data;
    } catch (error) {
      this.message(error.message);
      return null;
    } finally {
      this.busy = false;
      this.render();
      this.watch();
    }
  }

  refresh() { return this.call('/api/daydream', {}, 'GET'); }

  async deal() {
    this.picked = '';
    await this.call('/api/daydream/deal', { pack: this.packEl?.value || 'all' });
  }

  pick(text) {
    this.picked = text;
    this.render();
  }

  async daydream() {
    if (!this.picked) return;
    const played = await this.call('/api/daydream/play', { card: this.picked });
    if (played && this.customInput) this.customInput.value = '';
  }

  async play() {
    const showId = this.state?.status?.showId;
    if (!showId) return;
    const response = await fetch(`/api/dreams/shows/${showId}/play`, { method: 'POST' });
    const data = await response.json().catch(() => ({}));
    this.message(response.ok ? 'On stage now ✨' : data.error || 'Couldn’t start the show.');
  }

  message(text) { if (this.messageEl) this.messageEl.textContent = text; }

  /** Poll while Steve is working on a daydream. */
  watch() {
    const status = this.state?.status;
    const working = status?.step && !DONE.has(status.step);
    if (working && !this.timer) {
      this.timer = setInterval(() => {
        if (!this.busy) void this.refresh();
      }, 1500);
    } else if (!working && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.onChanged?.();
    }
  }

  filled() {
    const prompt = this.state?.prompt?.text || '';
    if (!prompt || !this.picked) return '';
    const answer = this.picked.replace(/[.!]+$/u, '');
    return /_{3,}/u.test(prompt) ? prompt.replace(/_{3,}/u, `«${answer}»`) : `${prompt} «${answer}»`;
  }

  render() {
    if (!this.root) return;
    const state = this.state || {};
    const status = state.status || {};
    const working = Boolean(status.step && !DONE.has(status.step));
    this.root.dataset.working = String(working);
    if (this.packEl && state.pack && !this.busy) this.packEl.value = state.pack;
    const off = this.busy || working;
    for (const btn of [this.drawBtn, this.stackBtn]) if (btn) btn.disabled = off;
    if (this.redrawBtn) this.redrawBtn.disabled = off || !state.prompt;

    if (this.blackEl) this.blackEl.textContent = state.prompt?.text || 'Draw a black card to start a daydream.';
    if (this.blackArt) {
      this.blackArt.hidden = !state.prompt?.art;
      if (state.prompt?.art) this.blackArt.src = state.prompt.art;
    }

    const filled = this.filled();
    if (this.pickedEl) {
      this.pickedEl.textContent = filled || (state.prompt ? 'Pick a white card from your hand, or write your own.' : 'Your card goes here.');
      this.pickedEl.dataset.empty = String(!filled);
    }
    if (this.goBtn) {
      this.goBtn.hidden = !filled;
      this.goBtn.disabled = off || !state.available;
      this.goBtn.title = state.available ? '' : 'Configure Steve’s GPT connection first.';
    }

    if (this.steveEl) {
      let line = 'Steve is waiting for a card…';
      if (status.step) {
        line = STEPS[status.step] || 'Working…';
        if (status.step === 'anchors' && status.anchors?.total) line = `Painting new world art ${status.anchors.done}/${status.anchors.total}…`;
        if (status.step === 'failed' && status.error) line = `${STEPS.failed} ${status.error}`;
        if (status.title && status.step !== 'writing') line = `“${status.title}” · ${line}`;
      }
      this.steveEl.textContent = line;
    }
    if (this.barEl) {
      const share = STEP_SHARE[status.step];
      this.barEl.hidden = !working;
      this.barEl.style.setProperty('--share', String(share ?? 0));
    }
    if (this.playBtn) this.playBtn.hidden = !(status.step === 'ready' && status.showId);

    if (this.handEl) {
      this.handEl.replaceChildren();
      for (const card of state.hand || []) {
        const btn = this.document.createElement('button');
        btn.type = 'button';
        btn.className = 'cards-white-card';
        btn.dataset.picked = String(card.text === this.picked);
        if (card.art) {
          const img = this.document.createElement('img');
          img.src = card.art;
          img.alt = '';
          img.className = 'cards-hand-art';
          btn.append(img);
        }
        const span = this.document.createElement('span');
        span.textContent = card.text;
        btn.append(span);
        btn.disabled = off || !state.prompt;
        btn.addEventListener('click', () => this.pick(card.text));
        this.handEl.append(btn);
      }
      if (!state.hand?.length) {
        const empty = this.document.createElement('p');
        empty.className = 'subtext';
        empty.textContent = 'Your hand is dealt with the black card.';
        this.handEl.append(empty);
      }
    }
  }
}
