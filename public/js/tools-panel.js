// The Tools tab: Steve's hands, in the cockpit. Shows whether tools are on,
// the freeze kill switch, the per-turn and daily budget, his cockpit-side
// YouTube music deck, the boundary attestation, and a live feed of receipts
// with one-click undo for reversible actions.
import { CockpitMusicPlayer, extractYouTubeId } from './music-player.js';
import { WHIMSY_GENRE_LABELS } from './stage-whimsy.js';
import { burstFrom } from './sparkle.js';

const endpoint = '/api/tools';
const POLL_MS = 3500;

async function request(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // A non-JSON body means an older server without this route: ask for a restart.
    throw new Error('Tools aren’t online yet — restart Steve to load them.');
  }
  if (!response.ok || !data.ok) throw new Error(data.error || 'Tools are unavailable.');
  return data;
}

export const DECISION = {
  ACCEPT: { tag: 'ok', word: 'ran' },
  DENY: { tag: 'no', word: 'refused' },
  HOLD: { tag: 'hold', word: 'held for you' },
  ERROR: { tag: 'no', word: 'errored' },
};

const SOURCE_LABEL = {
  public: 'open web',
  private: 'private',
  interior: 'interior',
};

export class ToolsPanel {
  constructor(document, { onUpdate } = {}) {
    this.document = document;
    this.onUpdate = onUpdate;
    const get = id => document.getElementById(id);
    this.status = get('tools-status');
    this.freeze = get('tools-freeze');
    this.frozenNote = get('tools-frozen-note');
    this.chips = get('tools-chips');
    this.receipts = get('tools-receipts');
    this.refresh = get('tools-refresh');

    // Music deck elements.
    this.deckEq = get('tools-deck-eq');
    this.deckNow = get('tools-deck-now');
    this.playerFrame = get('tools-player-frame');
    this.playerMount = get('tools-player-mount');
    this.playerEmpty = get('tools-player-empty');
    this.deckToggle = get('tools-deck-toggle');
    this.deckSkip = get('tools-deck-skip');
    this.deckVolume = get('tools-deck-volume');
    this.deckVolumeVal = get('tools-deck-volume-val');
    this.deckForm = get('tools-deck-form');
    this.deckInput = get('tools-deck-input');
    this.deckPlay = get('tools-deck-play');
    this.deckQueueAdd = get('tools-deck-queue-add');
    this.deckMsg = get('tools-deck-msg');
    this.deckQueueCount = get('tools-deck-queue-count');
    this.deckClear = get('tools-deck-clear');
    this.deckQueue = get('tools-deck-queue');

    // Boundary attestation elements.
    this.attDigest = get('tools-attestation-digest');
    this.attDesc = get('tools-attestation-desc');
    this.attVerbs = get('tools-attestation-verbs');
    this.attGuards = get('tools-attestation-guards');
    this.attProtected = get('tools-attestation-protected');

    // Whimsy bed music elements.
    this.whimsyCard = get('tools-whimsy-card');
    this.whimsyEq = get('tools-whimsy-eq');
    this.whimsyNow = get('tools-whimsy-now');
    this.whimsyForm = get('tools-whimsy-form');
    this.whimsyPhrase = get('tools-whimsy-phrase');
    this.whimsyGenre = get('tools-whimsy-genre');
    this.whimsyPlay = get('tools-whimsy-play');
    this.whimsyStop = get('tools-whimsy-stop');
    this.whimsyDreamAuto = get('tools-whimsy-dream-auto');
    this.whimsyVolume = get('tools-whimsy-volume');
    this.whimsyVolumeVal = get('tools-whimsy-volume-val');
    this.whimsyMute = get('tools-whimsy-mute');
    this.whimsyMsg = get('tools-whimsy-msg');
    this.unmutedWhimsyVolume = 35;

    this.state = null;
    this.busy = false;
    this.lastReceiptsKey = '';
    this.draggingVolume = false;
    this.draggingWhimsyVolume = false;
    this.player = new CockpitMusicPlayer({
      mountEl: this.playerMount,
      onEnded: () => this.deckAction({ action: 'ended' }),
      onStatus: msg => this.setDeckMessage(msg),
    });

    if (this.whimsyGenre && !this.whimsyGenre.children.length) {
      for (const [id, label] of Object.entries(WHIMSY_GENRE_LABELS)) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = label;
        this.whimsyGenre.append(opt);
      }
      this.whimsyGenre.value = 'neo_soul';
    }

    this.freeze?.addEventListener('click', () => this.toggleFreeze());
    this.refresh?.addEventListener('click', () => this.load());
    this.deckToggle?.addEventListener('click', () => {
      const deck = this.state?.deck;
      if (!deck?.playing) return;
      return this.deckAction({ action: deck.paused ? 'resume' : 'pause' }, { burstEl: this.deckToggle });
    });
    this.deckSkip?.addEventListener('click', () => this.deckAction({ action: 'skip' }, { burstEl: this.deckSkip }));
    this.deckClear?.addEventListener('click', () => this.deckAction({ action: 'clear_queue' }));
    this.deckVolume?.addEventListener('input', () => {
      this.draggingVolume = true;
      if (this.deckVolumeVal) this.deckVolumeVal.textContent = String(this.deckVolume.value);
    });
    this.deckVolume?.addEventListener('change', () => {
      this.draggingVolume = false;
      return this.deckAction({ action: 'volume', level: Number(this.deckVolume.value) });
    });
    this.deckForm?.addEventListener('submit', event => {
      event.preventDefault?.();
      return this.submitTrack('play', this.deckPlay);
    });
    this.deckQueueAdd?.addEventListener('click', () => this.submitTrack('queue', this.deckQueueAdd));

    this.whimsyForm?.addEventListener('submit', event => {
      event.preventDefault?.();
      return this.whimsyAction({
        action: 'play',
        phrase: this.whimsyPhrase?.value || '',
        genre: this.whimsyGenre?.value || 'neo_soul',
      }, { burstEl: this.whimsyPlay });
    });
    this.whimsyStop?.addEventListener('click', () => this.whimsyAction({ action: 'stop' }, { burstEl: this.whimsyStop }));
    this.whimsyGenre?.addEventListener('change', () => {
      if (this.state?.whimsy?.playing) {
        return this.whimsyAction({ action: 'genre', genre: this.whimsyGenre.value });
      }
    });
    this.whimsyDreamAuto?.addEventListener('change', () => {
      return this.whimsyAction({ action: 'dream_auto', dreamAutoScore: Boolean(this.whimsyDreamAuto.checked) });
    });
    this.whimsyVolume?.addEventListener('input', () => {
      this.draggingWhimsyVolume = true;
      if (this.whimsyVolumeVal) this.whimsyVolumeVal.textContent = String(this.whimsyVolume.value);
    });
    this.whimsyVolume?.addEventListener('change', () => {
      this.draggingWhimsyVolume = false;
      const level = Number(this.whimsyVolume.value);
      if (level > 0) this.unmutedWhimsyVolume = level;
      return this.whimsyAction({ action: 'volume', level });
    });
    this.whimsyMute?.addEventListener('click', () => {
      const current = Number(this.state?.whimsy?.volume ?? this.whimsyVolume?.value ?? 35);
      if (current > 0) {
        this.unmutedWhimsyVolume = current;
        return this.whimsyAction({ action: 'volume', level: 0 }, { burstEl: this.whimsyMute });
      }
      const restore = this.unmutedWhimsyVolume > 0 ? this.unmutedWhimsyVolume : 35;
      return this.whimsyAction({ action: 'volume', level: restore }, { burstEl: this.whimsyMute });
    });
    for (const btn of document.querySelectorAll?.('.tools-whimsy-preset') || []) {
      btn.addEventListener('click', () => {
        const phrase = btn.dataset.phrase || '';
        const genre = btn.dataset.genre || 'neo_soul';
        if (this.whimsyPhrase) this.whimsyPhrase.value = phrase;
        if (this.whimsyGenre) this.whimsyGenre.value = genre;
        return this.whimsyAction({ action: 'play', phrase, genre }, { burstEl: btn });
      });
    }
  }

  receiptsForTurn(turnNumber) {
    if (turnNumber == null || !this.state?.receipts?.length) return [];
    return this.state.receipts.filter(r => r.number === turnNumber);
  }

  setVisible(visible) {
    clearInterval(this.timer);
    if (visible) {
      this.load();
      this.timer = setInterval(() => this.load({ quiet: true }), POLL_MS);
      this.timer?.unref?.();
    }
  }

  setDeckMessage(msg) {
    if (this.deckMsg) this.deckMsg.textContent = msg || '';
  }

  setWhimsyMessage(msg) {
    if (this.whimsyMsg) this.whimsyMsg.textContent = msg || '';
  }

  async whimsyAction(payload, { burstEl } = {}) {
    try {
      const data = await request(`${endpoint}/whimsy`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      this.state = data;
      this.setWhimsyMessage('');
      this.render();
      if (burstEl) burstFrom(burstEl, { count: 10, speed: 120 });
      return true;
    } catch (error) {
      this.setWhimsyMessage(error.message);
      return false;
    }
  }

  async submitTrack(action, burstEl) {
    const raw = this.deckInput?.value || '';
    const videoId = extractYouTubeId(raw);
    if (!videoId) {
      this.setDeckMessage('Paste a YouTube link or 11-character video ID.');
      return;
    }
    this.setDeckMessage('');
    const ok = await this.deckAction({ action, video_id: videoId }, { burstEl });
    if (ok && this.deckInput) this.deckInput.value = '';
  }

  async load({ quiet = false } = {}) {
    try {
      const data = await request(endpoint);
      this.state = data;
      this.render();
    } catch (error) {
      if (!quiet && this.status) this.status.textContent = error.message;
    }
  }

  async toggleFreeze() {
    if (this.busy || !this.state) return;
    this.busy = true;
    if (this.freeze) this.freeze.disabled = true;
    try {
      const data = await request(`${endpoint}/freeze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frozen: !this.state.frozen }),
      });
      this.state = data;
      this.render();
      if (this.freeze) burstFrom(this.freeze, { count: 10, speed: 120 });
    } catch (error) {
      if (this.status) this.status.textContent = error.message;
    } finally {
      this.busy = false;
      if (this.freeze) this.freeze.disabled = false;
    }
  }

  async deckAction(payload, { burstEl } = {}) {
    try {
      const data = await request(`${endpoint}/deck`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      this.state = data;
      this.setDeckMessage('');
      this.render();
      if (burstEl) burstFrom(burstEl, { count: 10, speed: 120 });
      return true;
    } catch (error) {
      this.setDeckMessage(error.message);
      return false;
    }
  }

  async undoReceipt(receiptId, btn) {
    if (btn) btn.disabled = true;
    try {
      const data = await request(`${endpoint}/undo`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiptId }),
      });
      this.state = data;
      this.render();
      if (btn) burstFrom(btn, { count: 12, speed: 130 });
    } catch (error) {
      if (this.status) this.status.textContent = error.message;
      if (btn) btn.disabled = false;
    }
  }

  render() {
    const s = this.state;
    if (!s) return;
    const doc = this.document;

    if (this.status) {
      this.status.textContent = s.enabled
        ? 'Tools are ON. Steve can use them in turns you start.'
        : 'Tools are OFF (STEVE_TOOLS is not set). The switches here still arm for when you turn them on.';
      this.status.dataset.on = String(Boolean(s.enabled));
    }

    if (this.freeze) {
      this.freeze.textContent = s.frozen ? 'Unfreeze' : 'Freeze';
      this.freeze.setAttribute('aria-pressed', String(Boolean(s.frozen)));
      this.freeze.dataset.frozen = String(Boolean(s.frozen));
    }
    if (this.frozenNote) {
      this.frozenNote.textContent = s.frozen
        ? 'Frozen. The next tool Steve reaches for is stopped before it runs.'
        : 'Live. Tools run when the gate allows them.';
    }

    // Chips: budget and the deck.
    if (this.chips) {
      this.chips.innerHTML = '';
      const chip = (label, value, tone) => {
        const li = doc.createElement('li');
        li.className = 'tools-chip';
        if (tone) li.dataset.tone = tone;
        const k = doc.createElement('span'); k.className = 'tools-chip-k'; k.textContent = label;
        const v = doc.createElement('strong'); v.textContent = value;
        li.append(k, v);
        return li;
      };
      const b = s.budget || {};
      this.chips.append(
        chip('This turn', `${b.turn ?? 0} / ${b.perTurn ?? '—'}`),
        chip('Today', `${b.day ?? 0} / ${b.perDay ?? '—'}`),
      );
      const deck = s.deck;
      if (deck) {
        this.chips.append(
          chip('Playing', deck.playing ? (deck.paused ? `${short(deck.playing)} (paused)` : short(deck.playing)) : 'nothing'),
          chip('Queue', String(deck.queue_count ?? 0)),
          chip('Volume', String(deck.volume ?? 0)),
        );
      }
      if (s.whimsy) {
        this.chips.append(chip('Bed music', s.whimsy.playing ? short(s.whimsy.phrase || s.whimsy.genre) : 'quiet'));
      }
    }

    this.renderDeck(s.deck);
    this.renderWhimsy(s.whimsy);
    this.renderAttestation(s.attestation);

    // Receipts, newest first.
    if (this.receipts) {
      this.receipts.innerHTML = '';
      const list = s.receipts || [];
      const undoneSet = new Set((s.undoneReceiptIds || []).map(String));
      if (!list.length) {
        const empty = doc.createElement('li');
        empty.className = 'tools-empty cute-empty';
        empty.textContent = 'No tool use yet. When Steve reaches for one, it shows up here.';
        this.receipts.append(empty);
      } else {
        for (const r of list) this.receipts.append(this.receiptRow(r, undoneSet));
      }
    }
    const key = JSON.stringify((s.receipts || []).map(r => [r.number, r.decision, r.nomination]));
    if (key !== this.lastReceiptsKey) {
      this.lastReceiptsKey = key;
      this.onUpdate?.(s);
    }
  }

  renderDeck(deck) {
    if (!deck) return;
    const doc = this.document;
    const playingId = deck.playing || null;
    const isPlaying = Boolean(playingId && !deck.paused);

    if (this.deckEq) this.deckEq.dataset.playing = String(isPlaying);
    if (this.playerFrame) this.playerFrame.dataset.playing = String(isPlaying);
    if (this.playerEmpty) this.playerEmpty.hidden = Boolean(playingId);
    if (this.deckNow) {
      this.deckNow.dataset.playing = String(isPlaying);
      this.deckNow.textContent = playingId
        ? (deck.paused ? `Paused · ${playingId}` : `Playing · ${playingId}`)
        : 'Nothing playing';
    }
    if (this.deckToggle) {
      this.deckToggle.disabled = !playingId;
      this.deckToggle.textContent = playingId && !deck.paused ? 'Pause' : 'Play';
    }
    const queue = Array.isArray(deck.queue) ? deck.queue : [];
    if (this.deckSkip) this.deckSkip.disabled = !playingId && !queue.length;
    if (this.deckClear) this.deckClear.disabled = !queue.length;
    if (this.deckQueueCount) this.deckQueueCount.textContent = String(queue.length);

    if (!this.draggingVolume && this.deckVolume) {
      const vol = Number.isFinite(Number(deck.volume)) ? Number(deck.volume) : 50;
      this.deckVolume.value = String(vol);
      if (this.deckVolumeVal) this.deckVolumeVal.textContent = String(vol);
    }

    if (this.deckQueue) {
      this.deckQueue.innerHTML = '';
      if (!queue.length) {
        const empty = doc.createElement('li');
        empty.className = 'tools-queue-empty';
        empty.textContent = 'Queue is empty.';
        this.deckQueue.append(empty);
      } else {
        for (const id of queue) {
          const li = doc.createElement('li');
          li.textContent = id;
          this.deckQueue.append(li);
        }
      }
    }

    this.player.sync(deck);
  }

  renderWhimsy(whimsy) {
    if (!whimsy) return;
    const isPlaying = Boolean(whimsy.playing);
    if (this.whimsyCard) this.whimsyCard.dataset.playing = String(isPlaying);
    if (this.whimsyEq) this.whimsyEq.dataset.playing = String(isPlaying);
    if (this.whimsyStop) this.whimsyStop.disabled = !isPlaying;
    if (this.whimsyNow) {
      this.whimsyNow.dataset.playing = String(isPlaying);
      const genreLabel = WHIMSY_GENRE_LABELS[whimsy.genre] || whimsy.genre || '';
      this.whimsyNow.textContent = isPlaying
        ? `${short(whimsy.phrase || 'whimsy')} · ${genreLabel}`
        : 'Quiet';
    }
    if (this.whimsyPhrase && !this.whimsyPhrase.value && whimsy.phrase) {
      this.whimsyPhrase.value = whimsy.phrase;
    }
    if (this.whimsyGenre && whimsy.genre) {
      this.whimsyGenre.value = whimsy.genre;
    }
    if (this.whimsyDreamAuto && typeof whimsy.dreamAutoScore === 'boolean') {
      this.whimsyDreamAuto.checked = whimsy.dreamAutoScore;
    }
    if (!this.draggingWhimsyVolume && this.whimsyVolume) {
      const vol = Number.isFinite(Number(whimsy.volume)) ? Number(whimsy.volume) : 35;
      if (vol > 0) this.unmutedWhimsyVolume = vol;
      this.whimsyVolume.value = String(vol);
      if (this.whimsyVolumeVal) this.whimsyVolumeVal.textContent = String(vol);
      if (this.whimsyMute) {
        const muted = vol <= 0;
        this.whimsyMute.textContent = muted ? 'Unmute' : 'Mute';
        this.whimsyMute.setAttribute?.('aria-pressed', String(muted));
      }
    }
  }

  renderAttestation(att) {
    if (!att) return;
    const doc = this.document;
    if (this.attDigest) this.attDigest.textContent = att.digest ? String(att.digest).slice(0, 12) : '—';
    if (this.attDesc) this.attDesc.textContent = att.description || '';

    if (this.attVerbs) {
      this.attVerbs.innerHTML = '';
      for (const v of att.verbs || []) {
        if (!v.permitted) continue;
        const li = doc.createElement('li');
        const name = doc.createElement('span');
        name.className = 'tools-verb-name';
        name.textContent = v.name;
        const label = doc.createElement('span');
        label.textContent = v.label || '';
        const tag = doc.createElement('span');
        tag.className = 'tools-verb-tag';
        const src = v.source || 'interior';
        tag.dataset.source = src;
        tag.textContent = SOURCE_LABEL[src] || src;
        li.append(name, label, tag);
        this.attVerbs.append(li);
      }
    }

    if (this.attGuards) {
      this.attGuards.innerHTML = '';
      for (const inv of att.invariants || []) {
        const li = doc.createElement('li');
        li.textContent = `invariant: ${inv}`;
        this.attGuards.append(li);
      }
    }

    if (this.attProtected) {
      this.attProtected.innerHTML = '';
      for (const item of att.outOfScope || []) {
        const li = doc.createElement('li');
        li.textContent = `Out of scope: ${item}`;
        this.attProtected.append(li);
      }
    }
  }

  receiptRow(r, undoneSet = new Set()) {
    const doc = this.document;
    const li = doc.createElement('li');
    li.className = 'tools-receipt';
    const d = DECISION[r.decision] || { tag: 'no', word: String(r.decision || 'unknown').toLowerCase() };
    li.dataset.tag = d.tag;

    const head = doc.createElement('div');
    head.className = 'tools-receipt-head';
    const verb = doc.createElement('span');
    verb.className = 'tools-receipt-verb';
    verb.textContent = verbOf(r.nomination) || 'tool';
    const badge = doc.createElement('span');
    badge.className = 'tools-receipt-badge';
    badge.textContent = d.word;
    const num = doc.createElement('span');
    num.className = 'tools-receipt-num';
    num.textContent = r.number != null ? `turn ${r.number}` : '';
    head.append(verb, badge, num);

    const hasUndo = r.id != null && r.decision === 'ACCEPT' && r.receipt?.result?.undo;
    if (hasUndo) {
      const undoBtn = doc.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'btn sm quiet tools-receipt-undo';
      const alreadyUndone = undoneSet.has(String(r.id));
      undoBtn.textContent = alreadyUndone ? 'Undone' : 'Undo';
      undoBtn.disabled = alreadyUndone;
      undoBtn.addEventListener('click', () => this.undoReceipt(r.id, undoBtn));
      head.append(undoBtn);
    }

    li.append(head);

    const rationale = rationaleOf(r.receipt?.rationale);
    if (rationale) {
      const rat = doc.createElement('p');
      rat.className = 'tools-receipt-rationale';
      rat.textContent = `“${rationale}”`;
      li.append(rat);
    }

    const line = doc.createElement('div');
    line.className = 'tools-receipt-line';
    line.textContent = r.nomination || '';
    li.append(line);

    // What came back, or why it was refused.
    const body = bodyText(r);
    if (body) {
      const p = doc.createElement('p');
      p.className = 'tools-receipt-body';
      p.textContent = body;
      li.append(p);
    }
    return li;
  }
}

const short = id => (String(id).length > 14 ? String(id).slice(0, 13) + '…' : String(id));

export function verbOf(nomination) {
  const m = /verb=([a-z_]+)/.exec(String(nomination || ''));
  return m ? m[1] : '';
}

function rationaleOf(raw) {
  if (!raw) return '';
  const lines = String(raw).split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('NOMINATE '));
  return lines.join(' ');
}

export function bodyText(r) {
  if (r.decision === 'ACCEPT' && r.fetched) {
    if (r.fetched.error) return `fetch failed: ${r.fetched.error}`;
    return r.fetched.summary || '(no summary)';
  }
  if (r.feedback) {
    const reason = r.feedback.reason ? `${r.feedback.reason}` : '';
    const hint = r.feedback.hint ? ` — ${r.feedback.hint}` : '';
    return `${reason}${hint}`.trim();
  }
  if (r.error) return r.error;
  return '';
}
