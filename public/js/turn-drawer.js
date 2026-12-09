import { feelingOf } from './sparkle.js';
import { DISPLACED_REASONS, recallBreakdown } from './recall-breakdown.js';

const title = value => String(value || '').replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
const cueStatus = { queued: 'Queued', playing: 'Playing', played: 'Played', skipped: 'Skipped', interrupted: 'Interrupted' };
const reasons = {
  reaction: 'Tagged with other reactions, and not a strong enough match to cross emotions',
  slots: 'Relevant, but its pass was already full',
  budget: 'Over the 2,500-token memory budget',
  duplicate: 'Same text as a memory already sent',
};

export class TurnDrawer {
  constructor(document, { onInspect, onChange, onCount, restoreFocus } = {}) {
    this.document = document;
    const get = id => document.getElementById(`turn-drawer-${id}`);
    this.panel = document.getElementById('turn-drawer');
    this.body = document.getElementById('recall-body');
    this.title = get('title');
    this.number = get('number');
    this.scroll = get('scroll');
    this.detail = get('detail');
    this.history = get('history');
    this.stage = get('stage');
    this.thinking = get('thinking');
    this.thinkingTitle = get('thinking-title');
    this.thinkingText = get('thinking-text');
    this.status = get('status');
    this.inspect = get('behavior');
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
    this.inspect.addEventListener('click', () => {
      if (this.shown) onInspect?.(this.shown.id);
    });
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
    this.stage.hidden = this.body.hidden = this.inspect.hidden = this.thinking.hidden = true;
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
    if (this.loaded) this.renderStage();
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

  render({ turn, dialogue, events = [] }) {
    const lastAttempt = turn?.attempt_id ?? events.at(-1)?.attempt_id;
    const recent = events.filter(event => event.attempt_id === lastAttempt);
    const find = kind => recent.findLast(event => event.kind === kind)?.data;
    this.gate = find('gate');
    const event = recent.findLast(event => event.kind === 'performance');
    if (event && (!this.playback || event.id > this.playback.eventId)) {
      this.playback = { ...event.data, eventId: event.id };
    }
    this.loaded = true;
    this.status.textContent = '';
    this.stage.hidden = this.body.hidden = this.inspect.hidden = false;
    const thinking = find('reasoning_summary');
    this.thinking.hidden = !thinking && !turn?.thinkingSummaryRequested;
    this.thinkingTitle.textContent = `Reasoning summary${thinking?.effort ? ` · ${thinking.effort === 'xhigh' ? 'Extra high' : title(thinking.effort)}` : ''}`;
    this.thinkingText.textContent = thinking?.text || 'OpenAI returned no summary for this turn.';
    this.renderStage();
    this.renderRecall(find('recall'), find('appraisal'), turn, dialogue);
  }

  renderStage() {
    const selected = this.gate?.cues;
    const outcomes = this.playback?.cues;
    const count = selected?.length ?? outcomes?.length;
    const played = outcomes?.filter(cue => cue.status === 'played').length ?? 0;
    this.stage.replaceChildren(this.el('h3', 'Stage cues', 'field-label'));
    if (count != null) {
      this.onCount?.(this.shown.id, count);
      const confirmed = this.playback ? ` · ${played} played` : '';
      this.stage.append(this.el('p', `${count} selected${confirmed}`, 'subtext'));
    }
    const cues = outcomes?.length ? outcomes : selected || [];
    if (cues.length) {
      const list = this.el('ul', undefined, 'turn-cue-list');
      for (const cue of cues) {
        const row = this.el('li', undefined, 'reaction-cue');
        const status = cue.status || 'selected';
        row.append(this.el('span', cue.label || title(cue.id)),
          this.el('span', cueStatus[status] || title(status), `reaction-cue-status is-${status}`));
        list.append(row);
      }
      this.stage.append(list);
    }
    if (this.playback?.reason) this.stage.append(this.el('p', this.playback.reason, 'subtext'));
    else if (!this.playback && count !== 0) this.stage.append(this.el('p', 'No stage playback recorded for this turn.', 'subtext'));
    if (this.gate?.rejectedCues?.length) {
      const rejected = this.el('details', undefined, 'recall-interpretation');
      rejected.append(this.el('summary', `Rejected cues · ${this.gate.rejectedCues.length}`));
      for (const reason of this.gate.rejectedCues) rejected.append(this.el('p', reason, 'subtext'));
      this.stage.append(rejected);
    }
  }

  renderRecall(recall, appraisal, turn, dialogue) {
    this.body.innerHTML = '';
    this.body.append(this.el('h3', 'Recalled memories', 'field-label'));
    if (!recall) {
      this.body.append(this.el('p', 'This turn has no recall record.', 'subtext'));
      return;
    }

    const stimulus = dialogue?.find(item => item.role !== 'assistant');
    if (stimulus?.role === 'user') {
      const text = stimulus.content.trim();
      this.body.append(this.el('p', `You: ${text.length > 160 ? text.slice(0, 157) + '…' : text}`, 'recall-stimulus'));
    }
    if (turn?.activity_label) this.body.append(this.el('p', `Activity on this turn · ${turn.activity_label}`, 'subtext'));
    this.body.append(this.el('p', `${recall.selected.length} ${recall.selected.length === 1 ? 'memory' : 'memories'} sent to Steve`, 'recall-sent'));

    // Newer turns recall in one mood-tinted search; older ones had separate feeling passes.
    const tinted = Boolean(recall.mood);
    const passes = [
      ['topic', tinted ? 'Most relevant · topic, tinted by mood' : 'On topic · words and meaning'],
      ['primary', `Main feeling · ${title(recall.primaryReaction) || '—'}`],
      ['secondary', `Second feeling · ${title(recall.secondaryReaction) || '—'}`],
      ['linked', 'Connected · approved links'],
      // Older turns, recalled before the topic pass existed.
      ['cross', 'Cross-emotion · strong match'],
      ['context', 'Context · untagged'],
    ];
    const always = new Set(tinted ? ['topic'] : ['topic', 'primary', 'secondary']);
    for (const [bucket, heading] of passes) {
      const items = recall.selected.filter(item => item.bucket === bucket);
      if (!items.length && !always.has(bucket)) continue;
      if (!items.length && bucket === 'secondary' && !recall.secondaryReaction) continue;
      const group = this.el('section', undefined, 'recall-group');
      group.append(this.el('h3', heading, 'field-label'));
      if (!items.length) group.append(this.el('p', 'Nothing sent.', 'subtext'));
      for (const item of items) group.append(this.memory(item));
      this.body.append(group);
    }

    const interpretation = this.el('details', undefined, 'recall-group recall-interpretation');
    interpretation.append(this.el('summary', 'How Steve read this turn'));
    const read = this.el('div', undefined, 'recall-read');
    if (appraisal?.reaction) {
      read.append(this.feeling(appraisal.reaction, appraisal.intensity));
      if (appraisal.secondaryReaction) read.append(this.el('span', `2nd · ${title(appraisal.secondaryReaction)}`, 'pill'));
    } else {
      read.append(this.el('span', 'No appraisal', 'pill'));
    }
    interpretation.append(read);
    if (appraisal?.situation) interpretation.append(this.el('p', appraisal.situation, 'subtext'));
    if (recall.keywords?.length) interpretation.append(this.el('p', `Search phrases · ${recall.keywords.join(' / ')}`, 'subtext'));
    if (tinted) {
      interpretation.append(this.el('p', recall.mood.tilt > 0
        ? `Mood tint · ${recall.mood.feeling || 'off resting'} · ${Math.round(recall.mood.intensity * 100)}% moved, a matching memory counts up to ×${(1 + recall.mood.tilt).toFixed(2)}`
        : 'Mood tint · resting, topic decides', 'subtext'));
    }
    if (recall.delta) {
      interpretation.append(this.el('p', `Feeling now · ${recall.delta.feeling} · ${Math.round(recall.delta.strength * 100)}% strong, so memories saved feeling the same way score higher`, 'subtext'));
    }
    interpretation.append(this.el('p', `${recall.candidates} considered · ${recall.strategy === 'hybrid' ? 'meaning + words' : 'words only'}`, 'subtext'));
    this.body.append(interpretation);

    if (recall.displaced?.length) {
      const group = this.el('section', undefined, 'recall-group recall-skipped recall-displaced');
      group.append(this.el('h3', 'Pushed out by the modifiers', 'field-label'));
      for (const item of recall.displaced) {
        group.append(this.memory(item, `#${item.rawRank} on relevance alone · ${DISPLACED_REASONS[item.reason] || title(item.reason)}`));
      }
      this.body.append(group);
    }

    const pushedOut = new Set((recall.displaced || []).map(item => item.id));
    const notSent = (recall.skipped || []).filter(item => !pushedOut.has(item.id));
    if (notSent.length) {
      const group = this.el('section', undefined, 'recall-group recall-skipped');
      group.append(this.el('h3', 'Not sent', 'field-label'));
      for (const item of notSent) group.append(this.memory(item, reasons[item.reason] || title(item.reason)));
      this.body.append(group);
    }
  }

  memory(item, reason) {
    const card = this.el('article', undefined, 'recall-memory');
    card.append(this.el('p', item.text || `${title(item.kind)} #${item.id} (no longer available)`, 'recall-text'));
    const why = [
      item.matchedWords?.length ? `matched “${item.matchedWords.join('”, “')}”` : null,
      item.similarity == null ? null : `${Math.round(item.similarity * 100)}% similar in meaning`,
      item.feeling ? `felt ${item.feeling}` : null,
      Number.isFinite(item.moodMatch) && item.moodMatch > 0 ? `${Math.round(item.moodMatch * 100)}% mood match` : null,
      item.recentlyUsed ? 'used recently' : null,
      Number.isFinite(item.moodMatch) ? null : item.reactions?.length ? `tagged ${item.reactions.map(title).join(', ')}` : 'untagged',
      Number.isFinite(item.score) ? `score ${item.score}` : null,
    ].filter(Boolean).join(' · ');
    if (item.linkNote) card.append(this.el('p', `This ${item.linkNote}`, 'recall-link-note'));
    else card.append(this.el('p', why, 'subtext'));
    const breakdown = recallBreakdown(this.document, item);
    if (breakdown) card.append(breakdown);
    if (reason) card.append(this.el('p', reason, 'recall-reason'));
    return card;
  }
}
