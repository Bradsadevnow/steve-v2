import { feelingOf } from './sparkle.js';

const title = value => String(value || '').replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());

export class TurnDrawer {
  // renderStory(container, turnData, options) draws a turn's story; the cockpit passes NerdStats' renderer.
  constructor(document, { renderStory, onChange, onCount, restoreFocus } = {}) {
    this.document = document;
    const get = id => document.getElementById(`turn-drawer-${id}`);
    this.panel = document.getElementById('turn-drawer');
    this.story = get('story');
    this.renderStory = renderStory || null;
    this.title = get('title');
    this.number = get('number');
    this.scroll = get('scroll');
    this.detail = get('detail');
    this.history = get('history');
    this.thinking = get('thinking');
    this.thinkingTitle = get('thinking-title');
    this.thinkingText = get('thinking-text');
    this.status = get('status');
    this.footer = get('footer');
    this.closeButton = get('close');
    this.onChange = onChange;
    this.onCount = onCount;
    this.restoreFocus = restoreFocus;
    this.version = 0;
    this.shown = null;
    this.closeButton.addEventListener('click', () => this.close());
    this.panel.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      this.close();
    });
    get('recent').addEventListener('click', () => this.showHistory());
    document.getElementById('open-recent-turns').addEventListener('click', event => this.showHistory(event.currentTarget));
  }

  close({ focus = true } = {}) {
    if (this.panel.hidden) return;
    this.version++;
    this.panel.hidden = true;
    this.shown = null;
    this.onChange?.();
    if (focus) {
      if (this.opener?.isConnected) this.opener.focus();
      else this.restoreFocus?.(this.opener);
    }
    this.opener = null;
  }

  open(history, opener) {
    if (opener) this.opener = opener;
    this.title.textContent = history ? 'Recent turns' : 'Turn details';
    this.number.textContent = this.shown?.number != null ? `Turn #${this.shown.number}` : '';
    this.detail.hidden = history;
    this.history.hidden = !history;
    this.footer.hidden = history;
    this.panel.hidden = false;
    this.scroll.scrollTop = 0;
    this.onChange?.();
    this.closeButton.focus({ preventScroll: true });
  }

  async get(path) {
    const response = await fetch(`/api/behavior${path}`);
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Turn details are unavailable.');
    return data;
  }

  /** A new reply arrived. If the sidebar is open on the newest turn, it moves on to this one. */
  followLatest(turn) {
    const following = this.following && !this.panel.hidden && !this.detail.hidden;
    this.latestId = turn.id;
    if (following && this.shown?.id !== turn.id) void this.show(turn);
  }

  async showHistory(opener) {
    const version = ++this.version;
    this.shown = null;
    this.history.replaceChildren(this.el('p', 'Loading recent turns…', 'subtext'));
    this.open(true, opener);
    try {
      const { turns } = await this.get('');
      if (version !== this.version) return;
      const recent = turns.filter(turn => turn.status === 'committed').slice(0, 8);
      this.history.replaceChildren();
      if (!recent.length) this.history.append(this.el('p', 'Steve’s reactions will show up here after he replies.', 'subtext cute-empty'));
      for (const turn of recent) {
        const row = this.el('button', undefined, 'reaction-row');
        row.type = 'button';
        const head = this.el('div', undefined, 'reaction-row-head');
        head.append(this.el('span', `#${turn.number}`, 'subtext'));
        if (turn.reaction) head.append(this.feeling(turn.reaction, turn.intensity));
        row.append(head);
        if (turn.stimulus) row.append(this.el('p', turn.stimulus, 'reaction-stimulus'));
        row.addEventListener('click', () => this.show({ id: turn.id, number: turn.number }));
        this.history.append(row);
      }
    } catch (error) {
      if (version === this.version) this.history.replaceChildren(this.el('p', error.message, 'subtext'));
    }
  }

  async show(turn, opener) {
    const version = ++this.version;
    this.shown = turn;
    this.playback = null;
    this.gate = null;
    this.loaded = false;
    this.following = turn.id === this.latestId;
    this.story.hidden = this.thinking.hidden = true;
    this.thinking.open = false;
    this.status.textContent = 'Loading turn…';
    this.open(false, opener);
    try {
      const data = await this.get(`/${encodeURIComponent(turn.id)}`);
      if (version !== this.version) return;
      this.render(data);
    } catch (error) {
      if (version === this.version) this.status.textContent = error.message;
    }
  }

  setPlayback(id, playback) {
    if (this.shown?.id !== id || !playback || (this.playback?.eventId ?? 0) >= playback.eventId) return;
    this.playback = playback;
    if (this.loaded) this.renderTurnStory();
  }

  el(tag, text, className) {
    const node = this.document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  feeling(reaction, intensity) {
    const badge = this.el('span', [title(reaction), Number.isFinite(intensity) ? `${intensity}/5` : null].filter(Boolean).join(' · '), 'activity-pill');
    badge.dataset.feeling = feelingOf(reaction);
    return badge;
  }

  render(data) {
    const { turn, events = [] } = data;
    this.data = data;
    const lastAttempt = turn?.attempt_id ?? events.at(-1)?.attempt_id;
    const recent = events.filter(event => event.attempt_id === lastAttempt);
    const find = kind => recent.findLast(event => event.kind === kind)?.data;
    this.attempt = lastAttempt;
    this.gate = find('gate');
    const event = recent.findLast(event => event.kind === 'performance');
    if (event && (!this.playback || event.id > this.playback.eventId)) {
      this.playback = { ...event.data, eventId: event.id };
    }
    this.loaded = true;
    this.status.textContent = '';
    const thinking = find('reasoning_summary');
    this.thinking.hidden = !thinking && !turn?.thinkingSummaryRequested;
    this.thinkingTitle.textContent = `Reasoning summary${thinking?.effort ? ` · ${thinking.effort === 'xhigh' ? 'Extra high' : title(thinking.effort)}` : ''}`;
    this.thinkingText.textContent = thinking?.text || 'OpenAI returned no summary for this turn.';
    this.renderTurnStory();
  }

  /** The turn's whole story, drawn by the same renderer as NerdStats, with live stage playback folded in. */
  renderTurnStory() {
    const count = this.gate?.cues?.length ?? this.playback?.cues?.length;
    if (count != null) this.onCount?.(this.shown.id, count);
    if (!this.story || !this.renderStory) return;
    const events = this.data.events || [];
    const live = this.playback && !events.some(event => event.kind === 'performance' && event.id === this.playback.eventId)
      ? [{ id: this.playback.eventId, kind: 'performance', attempt_id: this.attempt, data: this.playback }] : [];
    this.story.hidden = false;
    this.renderStory(this.story, { ...this.data, events: [...events, ...live] }, { exchange: false });
  }
}
