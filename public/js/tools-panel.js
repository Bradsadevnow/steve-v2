// The Tools tab: Steve's hands, in the cockpit. Shows whether tools are on,
// the freeze kill switch, the per-turn and daily budget, his music deck, and a
// live feed of receipts — every tool he has reached for and what the gate did
// with it. Read-only except the freeze switch; nothing here edits his mind.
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
    this.state = null;
    this.busy = false;
    this.lastReceiptsKey = '';
    this.freeze?.addEventListener('click', () => this.toggleFreeze());
    this.refresh?.addEventListener('click', () => this.load());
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

  async load({ quiet = false } = {}) {
    try {
      const data = await request(endpoint);
      this.state = data;
      this.render();
    } catch (error) {
      if (!quiet) this.status.textContent = error.message;
    }
  }

  async toggleFreeze() {
    if (this.busy || !this.state) return;
    this.busy = true;
    this.freeze.disabled = true;
    try {
      const data = await request(`${endpoint}/freeze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frozen: !this.state.frozen }),
      });
      this.state = data;
      this.render();
    } catch (error) {
      this.status.textContent = error.message;
    } finally {
      this.busy = false;
      this.freeze.disabled = false;
    }
  }

  render() {
    const s = this.state;
    if (!s) return;
    const doc = this.document;

    this.status.textContent = s.enabled
      ? 'Tools are ON. Steve can use them in turns you start.'
      : 'Tools are OFF (STEVE_TOOLS is not set). The switches here still arm for when you turn them on.';
    this.status.dataset.on = String(Boolean(s.enabled));

    this.freeze.textContent = s.frozen ? 'Unfreeze' : 'Freeze';
    this.freeze.setAttribute('aria-pressed', String(Boolean(s.frozen)));
    this.freeze.dataset.frozen = String(Boolean(s.frozen));
    this.frozenNote.textContent = s.frozen
      ? 'Frozen. The next tool Steve reaches for is stopped before it runs.'
      : 'Live. Tools run when the gate allows them.';

    // Chips: budget and the deck.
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

    // Receipts, newest first.
    if (this.receipts) {
      this.receipts.innerHTML = '';
      const list = s.receipts || [];
      if (!list.length) {
        const empty = doc.createElement('li');
        empty.className = 'tools-empty cute-empty';
        empty.textContent = 'No tool use yet. When Steve reaches for one, it shows up here.';
        this.receipts.append(empty);
      } else {
        for (const r of list) this.receipts.append(this.receiptRow(r));
      }
    }
    const key = JSON.stringify((s.receipts || []).map(r => [r.number, r.decision, r.nomination]));
    if (key !== this.lastReceiptsKey) {
      this.lastReceiptsKey = key;
      this.onUpdate?.(s);
    }
  }

  receiptRow(r) {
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

    const line = doc.createElement('div');
    line.className = 'tools-receipt-line';
    line.textContent = r.nomination || '';

    li.append(head, line);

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
