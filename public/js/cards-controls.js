/** Dedicated Cards tab controller: drives the card_round activity while routing turns through Steve's normal chat/memory pipeline. */
export class CardsControls {
  constructor(document, { onActivityUpdated, onSendTurn } = {}) {
    this.document = document;
    this.onActivityUpdated = onActivityUpdated || null;
    this.onSendTurn = onSendTurn || null;
    const get = id => document.getElementById(id);
    this.panel = get('cards-panel');
    this.pack = get('cards-pack');
    this.roundEl = get('cards-round');
    this.deckStackBtn = get('cards-deck-stack');
    this.drawBtn = get('cards-draw-btn');
    this.redrawBtn = get('cards-redraw-btn');
    this.clearStageBtn = get('cards-clear-stage-btn');
    this.blackCardEl = get('cards-black-prompt');
    this.blackArtEl = get('cards-black-art');
    this.playedCardEl = get('cards-played-card');
    this.playedArtEl = get('cards-played-art');
    this.handEl = get('cards-hand');
    this.customForm = get('cards-custom-form');
    this.customInput = get('cards-custom-input');
    this.statusEl = get('cards-status');
    this.steveReplyEl = get('cards-steve-reply');
    this.activity = null;
    this.busy = false;

    this.deckStackBtn?.addEventListener('click', () => this.drawBlack());
    this.drawBtn?.addEventListener('click', () => this.drawBlack());
    this.redrawBtn?.addEventListener('click', () => this.act('redraw'));
    this.clearStageBtn?.addEventListener('click', () => this.act('clear_stage'));
    this.customForm?.addEventListener('submit', event => {
      event.preventDefault();
      const text = this.customInput?.value.trim();
      if (!text) return;
      this.customInput.value = '';
      void this.playWhite(text);
    });
  }

  setSteveReply(text) {
    if (!this.steveReplyEl) return;
    this.steveReplyEl.textContent = text || '';
  }

  async act(action, payload = {}, startIfInactive = false) {
    if (this.busy) return null;
    this.busy = true;
    this.renderButtons();
    try {
      const body = !this.activity && startIfInactive
        ? { activity_id: 'card_round', payload }
        : { activity_id: 'card_round', action, payload };
      const response = await fetch('/api/activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'Card action failed.');
      if (data.brain) this.onActivityUpdated?.(data.brain);
      else if (data.activity) this.sync(data.activity);
      if (this.statusEl) this.statusEl.textContent = '';
      return data;
    } catch (error) {
      if (this.statusEl) this.statusEl.textContent = error.message;
      return null;
    } finally {
      this.busy = false;
      this.renderButtons();
    }
  }

  async drawBlack() {
    const pack = this.pack?.value || 'all';
    const data = await this.act('draw', { draw: true, pack }, true);
    const prompt = data?.activity?.context?.data?.prompt;
    if (prompt && this.onSendTurn) {
      await this.onSendTurn(`New Black card: "${prompt}" — hit me with your best White card, Steve!`);
    }
  }

  async playWhite(text) {
    const prompt = this.activity?.context?.data?.prompt;
    const data = await this.act('play_card', { text });
    if (data && prompt && this.onSendTurn) {
      await this.onSendTurn(`For "${prompt}", I'm playing: "${text}". Top that!`);
    }
  }

  sync(activity) {
    const isCardRound = activity?.activity_id === 'card_round';
    this.activity = isCardRound ? activity : null;
    const data = isCardRound ? (activity.context?.data || {}) : {};
    if (this.roundEl) this.roundEl.textContent = data.round ? `Round ${data.round}` : 'No active round';
    const whiteArtMap = data.white_art || {};
    if (this.blackCardEl) {
      this.blackCardEl.textContent = data.prompt || 'Click the deck or “Draw Black Card” to start.';
    }
    if (this.blackArtEl) {
      this.blackArtEl.hidden = !data.prompt_art;
      if (data.prompt_art) this.blackArtEl.src = data.prompt_art;
    }
    const playedText = data.played?.user || '';
    if (this.playedCardEl) {
      this.playedCardEl.textContent = playedText || 'Slap a White card from your hand below.';
      this.playedCardEl.dataset.empty = String(!playedText);
    }
    if (this.playedArtEl) {
      const pArt = playedText ? whiteArtMap[playedText] : null;
      this.playedArtEl.hidden = !pArt;
      if (pArt) this.playedArtEl.src = pArt;
    }
    if (this.handEl) {
      this.handEl.innerHTML = '';
      const hand = Array.isArray(data.player_hand) ? data.player_hand : [];
      for (const text of hand) {
        const card = this.document.createElement('button');
        card.type = 'button';
        card.className = 'cards-white-card';
        const art = whiteArtMap[text];
        if (art) {
          const img = this.document.createElement('img');
          img.src = art;
          img.alt = '';
          img.className = 'cards-hand-art';
          card.append(img);
        }
        const span = this.document.createElement('span');
        span.textContent = text;
        card.append(span);
        card.disabled = this.busy || !data.prompt;
        card.addEventListener('click', () => { void this.playWhite(text); });
        this.handEl.append(card);
      }
      if (!hand.length) {
        const empty = this.document.createElement('p');
        empty.className = 'subtext';
        empty.textContent = 'Draw a Black card to deal your hand.';
        this.handEl.append(empty);
      }
    }
    this.renderButtons();
  }

  renderButtons() {
    const hasPrompt = Boolean(this.activity?.context?.data?.prompt);
    if (this.drawBtn) this.drawBtn.disabled = this.busy;
    if (this.deckStackBtn) this.deckStackBtn.disabled = this.busy;
    if (this.redrawBtn) this.redrawBtn.disabled = this.busy || !hasPrompt;
    if (this.clearStageBtn) this.clearStageBtn.disabled = this.busy || !hasPrompt;
  }
}
