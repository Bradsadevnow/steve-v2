// Recent turns as Steve read them: the appraisal's reactions and the cues the model returned.
const title = value => String(value || '').replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
const outcome = { played: '✓ played', playing: '▶ playing', queued: '… queued', skipped: '⨯ skipped', interrupted: '⏹ interrupted' };
const SHOWN = 8;

export class ReactionsCard {
  constructor(document, { onSelect } = {}) {
    this.document = document;
    this.list = document.getElementById('reactions-list');
    this.onSelect = onSelect;
    this.latestId = null;
    this.load();
  }

  observeLatest(turn) {
    if (!turn?.id || turn.id === this.latestId) return;
    this.latestId = turn.id;
    this.load();
    // Cue outcomes arrive after the stage plays them.
    clearTimeout(this.followUp);
    this.followUp = setTimeout(() => this.load(), 4000);
  }

  async load() {
    try {
      const response = await fetch('/api/behavior');
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Reactions are unavailable.');
      this.render(data.turns.filter(turn => turn.status === 'committed').slice(0, SHOWN));
    } catch (error) {
      this.list.textContent = error.message;
    }
  }

  el(tag, text, className) {
    const node = this.document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  render(turns) {
    this.list.innerHTML = '';
    if (!turns.length) {
      this.list.append(this.el('p', 'Steve’s reactions show up here after he replies.', 'subtext'));
      return;
    }
    for (const turn of turns) {
      const row = this.el('button', undefined, 'reaction-row');
      row.type = 'button';
      row.title = turn.stimulus ? `“${turn.stimulus}” · show in Recall` : 'Show in Recall';
      row.addEventListener('click', () => this.onSelect?.({ id: turn.id, number: turn.number }));
      const head = this.el('div', undefined, 'reaction-row-head');
      head.append(this.el('span', `#${turn.number}`, 'subtext'));
      head.append(this.el('span', turn.reaction ? `${title(turn.reaction)} · ${turn.intensity ?? '—'}/5` : 'No appraisal', 'activity-pill'));
      if (turn.secondaryReaction) head.append(this.el('span', `2nd · ${title(turn.secondaryReaction)}`, 'pill'));
      row.append(head);
      const cues = turn.playback?.cues || [];
      if (!cues.length) row.append(this.el('p', 'No cues returned', 'subtext'));
      for (const cue of cues) {
        const line = this.el('p', undefined, 'reaction-cue');
        line.append(this.el('span', cue.label || title(cue.id)), this.el('span', outcome[cue.status] || title(cue.status), `reaction-cue-status is-${cue.status}`));
        row.append(line);
      }
      this.list.append(row);
    }
  }
}
