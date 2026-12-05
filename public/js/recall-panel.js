// Shows which memories reached Steve's prompt for a turn, and why the near misses didn't.
const title = value => String(value || '').replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
const reasons = {
  reaction: 'Tagged with other reactions, and not a strong enough match to cross emotions',
  slots: 'Relevant, but the passes were already full',
  budget: 'Over the 600-token memory budget',
  duplicate: 'Same text as a memory already sent',
};

export class RecallPanel {
  constructor(document) {
    this.document = document;
    this.get = id => document.getElementById('recall-' + id);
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
    this.turnLabel.textContent = '';
    this.latestButton.hidden = true;
    this.clearButton.hidden = true;
  }

  observeLatest(turn) {
    if (!turn?.id || turn.id === this.latest?.id) return;
    this.latest = turn;
    if (this.following) this.load(turn);
  }

  show(turn) {
    this.following = turn.id === this.latest?.id;
    this.load(turn);
  }

  async load(turn) {
    this.shown = turn;
    const version = (this.version || 0) + 1;
    this.version = version;
    this.turnLabel.textContent = `Turn #${turn.number}`;
    this.latestButton.hidden = this.following;
    this.clearButton.hidden = false;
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

  render({ events }) {
    const lastAttempt = events.at(-1)?.attempt_id;
    const recent = events.filter(event => event.attempt_id === lastAttempt);
    const find = kind => recent.findLast(event => event.kind === kind)?.data;
    const appraisal = find('appraisal');
    const recall = find('recall');
    this.body.innerHTML = '';
    if (!recall) return this.message('This turn has no recall record.');

    const read = this.el('div', undefined, 'recall-read');
    if (appraisal?.reaction) {
      read.append(this.el('span', `${title(appraisal.reaction)} · ${appraisal.intensity}/5`, 'activity-pill'));
      if (appraisal.secondaryReaction) read.append(this.el('span', `2nd · ${title(appraisal.secondaryReaction)}`, 'pill'));
    } else {
      read.append(this.el('span', 'No appraisal', 'pill'));
    }
    this.body.append(read);
    if (appraisal?.situation) this.body.append(this.el('p', appraisal.situation, 'subtext recall-situation'));
    if (recall.keywords?.length) this.body.append(this.el('p', `Search phrases · ${recall.keywords.join(' / ')}`, 'subtext'));
    this.body.append(this.el('p', `${recall.candidates} relevant · ${recall.selected.length} sent · ${recall.strategy === 'hybrid' ? 'meaning + words' : 'words only'}`, 'subtext'));

    const passes = [
      ['primary', `Primary pass · ${title(recall.primaryReaction) || '—'}`],
      ['secondary', `Second pass · ${title(recall.secondaryReaction) || '—'}`],
      ['cross', 'Cross-emotion · strong match'],
      ['context', 'Context · untagged'],
    ];
    for (const [bucket, heading] of passes) {
      const items = recall.selected.filter(item => item.bucket === bucket);
      if (!items.length && bucket !== 'primary' && bucket !== 'secondary') continue;
      const group = this.el('section', undefined, 'recall-group');
      group.append(this.el('h3', heading, 'field-label'));
      if (!items.length) group.append(this.el('p', 'Nothing sent.', 'subtext'));
      for (const item of items) group.append(this.memory(item));
      this.body.append(group);
    }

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
    card.append(this.el('p', why, 'subtext'));
    if (reason) card.append(this.el('p', reason, 'recall-reason'));
    return card;
  }
}
