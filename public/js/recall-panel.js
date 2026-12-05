// Shows which memories reached Steve's prompt for a turn, and why the near misses didn't.
const title = value => String(value || '').replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
const reasons = {
  reaction: 'Tagged with other reactions, and not a strong enough match to cross emotions',
  slots: 'Relevant, but its pass was already full',
  budget: 'Over the 2,500-token memory budget',
  duplicate: 'Same text as a memory already sent',
};

export class RecallPanel {
  constructor(document) {
    this.document = document;
    this.get = id => document.getElementById('recall-' + id);
    this.panel = this.get('panel');
    this.body = this.get('body');
    this.turnLabel = this.get('turn');
    this.latestButton = this.get('latest');
    this.latest = null;
    this.shown = null;
    this.following = true;
    this.clearButton = this.get('clear');
    this.placeholder = this.body.innerHTML;
    this.latestButton.addEventListener('click', () => {
      this.following = true;
      if (this.latest) this.load(this.latest);
    });
    this.clearButton.addEventListener('click', () => this.clear());
  }

  // Empty the panel. The next reply shows up here as usual.
  clear() {
    this.version = (this.version || 0) + 1;
    this.shown = null;
    this.following = true;
    this.body.innerHTML = this.placeholder;
    this.body.scrollTop = 0;
    this.turnLabel.textContent = '';
    this.latestButton.hidden = true;
    this.clearButton.hidden = true;
  }

  observeLatest(turn) {
    if (!turn?.id) {
      if (this.latest || this.shown) this.clear();
      this.latest = null;
      return;
    }
    if (turn.id === this.latest?.id) return;
    this.latest = turn;
    if (this.following) this.load(turn);
    else this.updateTurnLabel();
  }

  show(turn) {
    this.following = turn.id === this.latest?.id;
    this.panel.scrollIntoView?.({ block: 'nearest' });
    return this.load(turn);
  }

  updateTurnLabel() {
    this.turnLabel.textContent = `${this.following ? 'Latest turn' : 'Earlier turn'} #${this.shown.number}`;
  }

  async load(turn) {
    this.shown = turn;
    const version = (this.version || 0) + 1;
    this.version = version;
    this.updateTurnLabel();
    this.latestButton.hidden = this.following;
    this.clearButton.hidden = false;
    this.message('Loading recall…');
    this.body.scrollTop = 0;
    try {
      const response = await fetch(`/api/behavior/${turn.id}`);
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Turn details are unavailable.');
      if (version === this.version) this.render(data);
    } catch (error) {
      if (version === this.version) this.message(error.message);
    }
  }

  message(text) {
    this.body.innerHTML = '';
    this.body.append(this.el('p', text, 'subtext'));
  }

  el(tag, text, className) {
    const node = this.document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  render({ turn, dialogue, events }) {
    const lastAttempt = turn?.attempt_id ?? events.at(-1)?.attempt_id;
    const recent = events.filter(event => event.attempt_id === lastAttempt);
    const find = kind => recent.findLast(event => event.kind === kind)?.data;
    const appraisal = find('appraisal');
    const recall = find('recall');
    this.body.innerHTML = '';
    if (!recall) return this.message('This turn has no recall record.');

    const stimulus = dialogue?.find(item => item.role !== 'assistant');
    if (stimulus?.role === 'user') {
      const text = stimulus.content.trim();
      this.body.append(this.el('p', `You: ${text.length > 160 ? text.slice(0, 157) + '…' : text}`, 'recall-stimulus'));
    }
    if (turn?.activity_label) this.body.append(this.el('p', `Activity on this turn · ${turn.activity_label}`, 'subtext'));
    this.body.append(this.el('p', `${recall.selected.length} ${recall.selected.length === 1 ? 'memory' : 'memories'} sent to Steve`, 'recall-sent'));

    const passes = [
      ['topic', 'On topic · words and meaning'],
      ['primary', `Main feeling · ${title(recall.primaryReaction) || '—'}`],
      ['secondary', `Second feeling · ${title(recall.secondaryReaction) || '—'}`],
      ['linked', 'Connected · approved links'],
      // Older turns, recalled before the topic pass existed.
      ['cross', 'Cross-emotion · strong match'],
      ['context', 'Context · untagged'],
    ];
    const always = new Set(['topic', 'primary', 'secondary']);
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
      read.append(this.el('span', `${title(appraisal.reaction)} · ${appraisal.intensity}/5`, 'activity-pill'));
      if (appraisal.secondaryReaction) read.append(this.el('span', `2nd · ${title(appraisal.secondaryReaction)}`, 'pill'));
    } else {
      read.append(this.el('span', 'No appraisal', 'pill'));
    }
    interpretation.append(read);
    if (appraisal?.situation) interpretation.append(this.el('p', appraisal.situation, 'subtext'));
    if (recall.keywords?.length) interpretation.append(this.el('p', `Search phrases · ${recall.keywords.join(' / ')}`, 'subtext'));
    interpretation.append(this.el('p', `${recall.candidates} considered · ${recall.strategy === 'hybrid' ? 'meaning + words' : 'words only'}`, 'subtext'));
    this.body.append(interpretation);

    if (recall.skipped?.length) {
      const group = this.el('section', undefined, 'recall-group recall-skipped');
      group.append(this.el('h3', 'Not sent', 'field-label'));
      for (const item of recall.skipped) group.append(this.memory(item, reasons[item.reason] || title(item.reason)));
      this.body.append(group);
    }
  }

  memory(item, reason) {
    const card = this.el('article', undefined, 'recall-memory');
    card.append(this.el('p', item.text || `${title(item.kind)} #${item.id} (no longer available)`, 'recall-text'));
    const why = [
      item.matchedWords?.length ? `matched “${item.matchedWords.join('”, “')}”` : null,
      item.similarity == null ? null : `${Math.round(item.similarity * 100)}% similar in meaning`,
      item.recentlyUsed ? 'used recently' : null,
      item.reactions?.length ? `tagged ${item.reactions.map(title).join(', ')}` : 'untagged',
      Number.isFinite(item.score) ? `score ${item.score}` : null,
    ].filter(Boolean).join(' · ');
    if (item.linkNote) card.append(this.el('p', `This ${item.linkNote}`, 'recall-link-note'));
    else card.append(this.el('p', why, 'subtext'));
    if (reason) card.append(this.el('p', reason, 'recall-reason'));
    return card;
  }
}
