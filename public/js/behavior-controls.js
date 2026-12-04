import { AFFECT_STATS } from './steve-sidebar.js';

const criteria = {
  appraisal: 'Reaction fit', recall: 'Memory helped', expression: 'Expression fit',
  mood: 'Mood stayed consistent', repetition: 'Avoided repetition',
};
const ratings = { worked: 'Worked', needs_work: 'Needs work', not_observed: 'Not observed' };
const title = value => String(value || '—').replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
const count = (value, suffix = '') => value == null ? '—' : value.toLocaleString() + suffix;
const turnLabel = number => `Turn #${number}`;
const localDate = time => new Date(time).toLocaleString();

function average(values) {
  const numbers = values.filter(Number.isFinite);
  return numbers.length ? Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length) : null;
}

function playbackCounts(turns) {
  const counts = { played: 0, playing: 0, queued: 0, skipped: 0, interrupted: 0 };
  for (const turn of turns) {
    for (const cue of turn.playback?.cues || []) counts[cue.status]++;
  }
  return Object.entries(counts).filter(([, value]) => value).map(([key, value]) => `${value} ${key}`).join(' · ');
}

async function request(path = '', body) {
  const response = await fetch('/api/behavior' + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Behavior records are unavailable.');
  return data;
}

export class BehaviorControls {
  constructor(document, showChat) {
    this.document = document;
    this.showChat = showChat;
    this.byId = id => document.getElementById(`behavior-${id}`);
    this.note = this.byId('note-text');
    this.noteStatus = this.byId('note-status');
    this.dialog = this.byId('detail');
    this.filters = new Map(['activity', 'model', 'prompt', 'run', 'think'].map(key => [key, this.byId(key)]));
    this.fields = new Map();
    this.turns = [];
    this.families = [];
    this.limit = 30;
    this.listRequest = 0;
    this.detailRequest = 0;
    for (const [key, label] of Object.entries(criteria)) {
      const field = this.element('select');
      this.options(field, Object.entries(ratings), 'Unrated');
      const group = this.element('label', label);
      group.append(field);
      this.byId('rating-fields').append(group);
      this.fields.set(key, field);
    }
    this.byId('note-form').addEventListener('submit', event => {
      event.preventDefault();
      this.saveFeedback();
    });
    this.byId('note-latest').addEventListener('click', () => this.selectTarget(this.latest));
    this.byId('pin').addEventListener('click', () => this.togglePin());
    this.byId('refresh').addEventListener('click', () => this.load());
    this.byId('filters').addEventListener('change', event => {
      this.limit = 30;
      if (['behavior-from', 'behavior-through'].includes(event.target.id)) this.load();
      else this.render();
    });
    this.byId('filters').addEventListener('submit', event => event.preventDefault());
    this.byId('show-more').addEventListener('click', () => {
      this.limit += 30;
      this.renderTurnList();
    });
    this.byId('reset-cell').addEventListener('click', () => this.selectCell(null));
    this.byId('close').addEventListener('click', () => this.dialog.close());
    this.dialog.addEventListener('close', () => { this.detailId = null; });
    this.byId('note-on-turn').addEventListener('click', () => this.noteOnTurn());
    this.byId('episode-form').addEventListener('submit', event => {
      event.preventDefault();
      this.saveEpisode();
    });
    this.updateTarget();
  }

  element(tag, label, className) {
    const node = this.document.createElement(tag);
    if (label !== undefined) node.textContent = label;
    if (className) node.className = className;
    return node;
  }

  options(field, entries, first = 'All') {
    const selected = field.value;
    field.innerHTML = '';
    for (const [value, label] of [['', first], ...entries]) {
      const option = this.element('option', label);
      option.value = value;
      field.append(option);
    }
    field.value = entries.some(([value]) => value === selected) ? selected : '';
  }

  setVisible(visible) {
    this.visible = visible;
    if (visible) this.load();
  }

  updated({ id, feedbackTarget, quickRating }) {
    this.pin = feedbackTarget;
    this.updateTarget();
    if (quickRating) this.byId('quick-status').textContent = `· ${ratings[quickRating.rating]} saved on ${turnLabel(quickRating.number)}`;
    if (this.visible || id === this.detailId) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = setTimeout(() => {
        if (this.visible) this.load();
        if (this.detailId) this.loadDetail(this.detailId);
      }, 200);
    }
  }

  hasDraft() {
    return Boolean(this.note.value.trim() || [...this.fields.values()].some(field => field.value));
  }

  observeTurn(turn) {
    if (!turn?.id || this.latest?.number > turn.number) return;
    this.latest = turn;
    if (!this.target || (!this.targetLocked && !this.hasDraft())) this.selectTarget(turn);
  }

  selectTarget(turn, locked = false) {
    this.target = turn;
    this.targetLocked = locked;
    this.updateTarget();
  }

  updateTarget() {
    const pinned = this.pin?.id && this.pin.id === this.target?.id;
    this.byId('note-target').textContent = this.target ? `· ${turnLabel(this.target.number)}${pinned ? ' · Pinned' : ''}` : '';
    this.byId('note-save').disabled = !this.target || Boolean(this.saving);
    this.byId('pin').disabled = !this.target;
    this.byId('pin').textContent = pinned ? 'Unpin Stream Deck' : 'Pin for Stream Deck';
  }

  async togglePin() {
    const id = this.pin?.id === this.target.id ? null : this.target.id;
    try {
      const data = await request('/pin', { id });
      this.pin = data.feedbackTarget;
      this.updateTarget();
      this.noteStatus.textContent = this.pin ? `${turnLabel(this.pin.number)} pinned for quick ratings.` : 'Quick ratings follow the latest committed turn.';
    } catch (error) {
      this.noteStatus.textContent = error.message;
    }
  }

  async saveFeedback() {
    if (!this.target || this.saving) return;
    const note = this.note.value;
    const selected = Object.fromEntries([...this.fields].map(([key, field]) => [key, field.value]).filter(([, value]) => value));
    this.saving = true;
    this.updateTarget();
    try {
      const { number } = await request(`/${this.target.id}/feedback`, { note, ratings: selected });
      if (this.note.value === note) this.note.value = '';
      for (const [key, value] of Object.entries(selected)) {
        if (this.fields.get(key).value === value) this.fields.get(key).value = '';
      }
      this.noteStatus.textContent = `Saved on ${turnLabel(number)}.`;
      if (!this.targetLocked && !this.hasDraft()) this.selectTarget(this.latest);
    } catch (error) {
      this.noteStatus.textContent = error.message;
    } finally {
      this.saving = false;
      this.updateTarget();
    }
  }

  async load() {
    const version = ++this.listRequest;
    const from = this.byId('from').value;
    const to = this.byId('through').value;
    const params = new URLSearchParams({ from, to });
    const status = this.byId('status');
    if (from && to && from > to) {
      status.textContent = 'Choose an end date on or after the start date.';
      return;
    }
    try {
      const data = await request(`?${params}`);
      if (version !== this.listRequest) return;
      this.turns = data.turns;
      this.families = data.families;
      this.clipped = data.clipped;
      this.pin = data.feedbackTarget;
      this.updateTarget();
      const columns = {
        activity: turn => [turn.activity_id, turn.activity_label], model: turn => [turn.model, turn.model],
        prompt: turn => [turn.promptVersion, turn.promptVersion], run: turn => [turn.activity_run_id, `${turn.activity_label} · ${turn.activity_run_id?.slice(0, 8)}`],
      };
      for (const [key, read] of Object.entries(columns)) {
        const choices = new Map(this.turns.map(read).filter(([value]) => value));
        this.options(this.filters.get(key), [...choices].sort((a, b) => a[1].localeCompare(b[1])));
      }
      this.render();
    } catch (error) {
      if (version === this.listRequest) status.textContent = error.message;
    }
  }

  render() {
    const matching = (key, value) => !this.filters.get(key).value || this.filters.get(key).value === String(value);
    this.filtered = this.turns.filter(turn => matching('activity', turn.activity_id) && matching('model', turn.model)
      && matching('prompt', turn.promptVersion) && matching('run', turn.activity_run_id) && matching('think', turn.enableThinking));
    const committed = this.filtered.filter(turn => turn.status === 'committed');
    const fit = committed.filter(turn => turn.ratings.appraisal === 'worked').length;
    const scored = fit + committed.filter(turn => turn.ratings.appraisal === 'needs_work').length;
    const recallWorked = committed.filter(turn => turn.ratings.recall === 'worked').length;
    const recallScored = recallWorked + committed.filter(turn => turn.ratings.recall === 'needs_work').length;
    const denied = committed.filter(turn => turn.gateDecision !== 'ACCEPT').length;
    const rejected = committed.reduce((sum, turn) => sum + (turn.rejectedCues || 0), 0);
    const repetitions = committed.reduce((result, turn, index) => {
      const earlier = committed[index + 1];
      if (!earlier || earlier.number + 1 !== turn.number) return result;
      const played = item => (item.playback?.cues || []).filter(cue => ['played', 'interrupted'].includes(cue.status));
      if (played(turn).some(cue => played(earlier).some(prior => cue.id === prior.id))) result.cues++;
      if (turn.recallRefs?.some(ref => earlier.recallRefs?.some(prior => ref.id === prior.id && ref.kind === prior.kind))) result.memories++;
      return result;
    }, { cues: 0, memories: 0 });
    this.byId('status').textContent = this.clipped ? 'Showing up to 500 recent turns. Narrow the dates for an earlier sample.' : '';
    const stats = [
      ['Reaction fit', scored ? `${fit}/${scored} · ${Math.round(100 * fit / scored)}%` : 'Unrated', `${committed.length} committed turns`],
      ['Memory helped', recallScored ? `${recallWorked}/${recallScored}` : 'Unrated', `${committed.filter(turn => turn.recallCount > 0).length} turns recalled memory`],
      ['Validation', `${denied} adjusted or refused`, `${rejected} cue proposals rejected`],
      ['Avg. first text / commit', `${count(average(committed.map(turn => turn.firstTextMs)), ' ms')} / ${count(average(committed.map(turn => turn.commitMs)), ' ms')}`, `${committed.filter(turn => Number.isFinite(turn.firstTextMs)).length} first-text samples`],
      ['Avg. stage start', count(average(committed.map(turn => turn.playback?.firstPlayedMs)), ' ms'), 'From commit to stage confirmation'],
      ['Avg. tokens per call', `${count(average(committed.map(turn => turn.appraisalUsage?.total_tokens)))} / ${count(average(committed.map(turn => turn.usage?.total_tokens)))}`, 'Appraisal / composition'],
      ['Back-to-back reuse', `${repetitions.cues} cue · ${repetitions.memories} memory`, 'Consecutive turns sharing a played cue or recalled item'],
    ];
    const metrics = this.byId('metrics');
    metrics.innerHTML = '';
    for (const [label, value, description] of stats) {
      const card = this.element('div', undefined, 'card behavior-metric');
      card.append(this.element('h2', label), this.element('strong', value), this.element('span', description, 'subtext'));
      metrics.append(card);
    }
    const mood = this.byId('mood');
    mood.innerHTML = '';
    const recent = committed.filter(turn => turn.affectAfter).slice(0, 6).reverse();
    if (recent.length) {
      const points = this.element('div', undefined, 'behavior-mood-trend');
      for (const turn of recent) {
        const point = this.element('span', title(turn.affectAfter.mood), 'behavior-chip');
        point.title = turnLabel(turn.number);
        points.append(point);
      }
      mood.append(this.element('p', 'Recent mood · oldest to newest', 'subtext'), points);
    } else mood.append(this.element('p', 'Mood history appears as turns commit.', 'subtext'));
    this.byId('playback').textContent = playbackCounts(committed) || 'No stage cues yet.';
    this.renderHeatmap(committed);
    this.renderTurnList();
  }

  renderHeatmap(turns) {
    const table = this.byId('heatmap');
    table.innerHTML = '';
    const head = this.element('thead');
    const headings = this.element('tr');
    for (const label of ['Reaction', '1', '2', '3', '4', '5']) {
      const cell = this.element('th', label);
      cell.scope = 'col';
      headings.append(cell);
    }
    head.append(headings);
    const body = this.element('tbody');
    for (const family of this.families) {
      const row = this.element('tr');
      const heading = this.element('th', family.label);
      heading.scope = 'row';
      row.append(heading);
      for (let intensity = 1; intensity <= 5; intensity++) {
        const hits = turns.filter(turn => turn.reaction === family.id && turn.intensity === intensity).length;
        const cell = this.element('td');
        const button = this.element('button', String(hits));
        button.type = 'button';
        button.disabled = hits === 0;
        button.dataset.level = Math.min(hits, 5);
        button.setAttribute('aria-label', `${family.label}, intensity ${intensity}, ${hits} turns`);
        button.setAttribute('aria-pressed', String(this.cell?.reaction === family.id && this.cell.intensity === intensity));
        button.addEventListener('click', () => {
          this.selectCell({ reaction: family.id, intensity });
          this.byId('turns-title').focus();
        });
        cell.append(button);
        row.append(cell);
      }
      body.append(row);
    }
    table.append(head, body);
  }

  selectCell(cell) {
    this.cell = cell;
    this.limit = 30;
    this.render();
  }

  renderTurnList() {
    const turns = this.filtered.filter(turn => !this.cell || (turn.reaction === this.cell.reaction && turn.intensity === this.cell.intensity));
    const list = this.byId('turn-list');
    list.innerHTML = '';
    this.byId('turns-title').textContent = `${this.cell ? `${title(this.cell.reaction)} ${this.cell.intensity}/5` : 'Turns'} · ${turns.length}`;
    this.byId('reset-cell').hidden = !this.cell;
    this.byId('show-more').hidden = turns.length <= this.limit;
    if (!turns.length) list.append(this.element('p', 'No turns match these filters.', 'subtext'));
    for (const turn of turns.slice(0, this.limit)) {
      const row = this.element('button', undefined, 'behavior-turn');
      row.type = 'button';
      const reaction = turn.reaction ? `${title(turn.reaction)} ${turn.intensity}/5` : title(turn.status);
      const mood = turn.affectAfter ? `Mood ${title(turn.affectAfter.mood)}` : '';
      const rating = ratings[turn.ratings.appraisal];
      const context = this.element('span', `${turn.activity_label} · ${reaction}`);
      if (turn.stimulus) context.append(this.element('span', turn.stimulus, 'behavior-stimulus subtext'));
      row.append(this.element('strong', turnLabel(turn.number)), context,
        this.element('span', [mood, playbackCounts([turn]), rating].filter(Boolean).join(' · ') || '—', 'subtext'));
      row.title = localDate(turn.started_at);
      row.addEventListener('click', () => this.openDetail(turn.id));
      list.append(row);
    }
  }

  openDetail(id) {
    this.detailId = id;
    this.detailTurn = null;
    this.byId('note-on-turn').disabled = true;
    this.byId('episode').hidden = true;
    this.byId('episode').open = false;
    this.byId('episode-title').value = '';
    this.byId('episode-summary').value = '';
    this.byId('episode-status').textContent = '';
    this.byId('detail-title').textContent = 'Turn details';
    this.byId('detail-body').textContent = 'Loading…';
    if (!this.dialog.open) this.dialog.showModal();
    this.loadDetail(id);
  }

  async loadDetail(id) {
    const version = ++this.detailRequest;
    try {
      const data = await request(`/${id}`);
      if (version !== this.detailRequest || this.detailId !== id) return;
      this.renderDetail(data);
    } catch (error) {
      if (version === this.detailRequest && this.detailId === id) this.byId('detail-body').textContent = error.message;
    }
  }

  renderDetail({ turn, dialogue, events, feedback, feedbackTarget }) {
    this.detailTurn = turn;
    this.pin = feedbackTarget;
    this.updateTarget();
    this.byId('note-on-turn').disabled = false;
    this.byId('episode').hidden = turn.status !== 'committed' || dialogue.length < 2;
    this.byId('detail-title').textContent = turnLabel(turn.number);
    const body = this.byId('detail-body');
    body.innerHTML = '';
    body.append(this.element('p', `${turn.activity_label} · ${title(turn.status)} · ${localDate(turn.started_at)}`, 'subtext'));
    const section = (name, lines) => {
      const panel = this.element('section', undefined, 'card behavior-detail-section');
      panel.append(this.element('h3', name));
      for (const line of lines) panel.append(this.element('p', line));
      body.append(panel);
    };
    section('Exchange', dialogue.length ? dialogue.map(line => `${line.role === 'assistant' ? 'Steve' : line.role === 'system' ? 'Activity' : 'You'} · ${line.content}`) : ['Dialogue unavailable.']);
    const attemptIds = [...new Set(events.map(event => event.attempt_id))];
    for (const [index, attempt] of attemptIds.entries()) {
      if (attemptIds.length > 1) body.append(this.element('h3', `Attempt ${index + 1}`));
      const recent = events.filter(event => event.attempt_id === attempt);
      const find = kind => recent.findLast(event => event.kind === kind)?.data;
      const appraisal = find('appraisal');
      if (appraisal) section('Appraisal', [appraisal.reaction ? `${title(appraisal.reaction)} · ${appraisal.intensity}/5` : title(appraisal.status),
        appraisal.secondaryReaction ? `Secondary · ${title(appraisal.secondaryReaction)}` : appraisal.recallIssue,
        appraisal.situation || appraisal.reason, Number.isFinite(appraisal.ms) ? `${appraisal.ms} ms · ${count(appraisal.usage?.total_tokens, ' tokens')}` : null].filter(Boolean));
      const recall = find('recall');
      if (recall) section('Memory recall', [
        `${recall.candidates} relevant · ${recall.selected.filter(item => item.injected !== false).length} sent to composition`,
        recall.keywords?.length ? `Search phrases · ${recall.keywords.join(' / ')}` : null,
        recall.strategy === 'hybrid' ? 'Search used meaning and words.' : null,
        ...recall.selected.map(item => {
          const reaction = item.bucket === 'primary' ? recall.primaryReaction : item.bucket === 'secondary' ? recall.secondaryReaction : null;
          return [`${title(item.kind)} #${item.id}`, reaction ? `${title(item.bucket)} · ${title(reaction)}` : item.bucket ? 'Context match' : null,
            `${item.matches + (item.keywordMatches || 0)} word matches`, item.similarity == null ? null : `${Math.round(item.similarity * 100)}% semantic similarity`,
          ].filter(Boolean).join(' · ') + (item.text ? `\n${item.text}` : '');
        }),
      ].filter(Boolean));
      const composition = find('composition');
      if (composition) section('Response', [
        `${composition.model || 'Model unavailable'} · ${composition.promptVersion} · Thinking ${composition.enableThinking ? 'on' : 'off'}`,
        `${count(composition.firstTextMs, ' ms')} to first text · ${count(composition.durationMs, ' ms')} in composition · ${count(composition.usage?.total_tokens, ' tokens')}`,
      ]);
      const gate = find('gate');
      if (gate) section('Validation', [`${title(gate.decision)} · ${gate.reason}`, `Reply pose · ${title(gate.acceptedPose)}`, ...gate.rejectedCues]);
      const stagePose = find('stage_pose');
      const playback = find('performance');
      if (gate || playback) section('Stage cues', [
        stagePose?.status === 'overridden' ? `Manual override kept ${title(stagePose.activePose)} active.` : null,
        playback?.reason,
        ...(playback?.cues || gate?.cues || []).map(cue => `${cue.label || title(cue.id)} · ${title(cue.status || 'selected')} · ${cue.intensity ?? 'default'} intensity`),
        !playback && !gate?.cues.length ? 'No expression cues selected.' : null,
      ].filter(Boolean));
      const commit = find('commit');
      if (commit) section('Persistent mood', [
        `${title(commit.affectBefore.mood)} → ${title(commit.affectAfter.mood)}`,
        ...Object.entries(AFFECT_STATS).map(([key, { label }]) =>
          `${label} · ${commit.affectBefore[key].toFixed(2)} → ${commit.affectAfter[key].toFixed(2)}`),
      ]);
      const interrupted = find('cancelled') || find('failed');
      if (interrupted) section('Attempt ended', [interrupted.reason]);
    }
    section('Private feedback', feedback.length ? feedback.flatMap(item => [
      `${title(item.source)} · ${localDate(item.created_at)}`, item.note,
      ...Object.entries(item.ratings).map(([key, value]) => `${criteria[key]} · ${ratings[value]}`),
    ].filter(Boolean)) : ['No feedback yet.']);
  }

  noteOnTurn() {
    if (!this.detailTurn) return;
    if (this.target?.id !== this.detailTurn.id && this.hasDraft()) {
      this.dialog.close();
      this.showChat();
      this.noteStatus.textContent = 'Save the current draft before switching turns.';
    } else {
      this.selectTarget(this.detailTurn, true);
      this.dialog.close();
      this.showChat();
    }
    this.document.getElementById('rehearsal-notes').open = true;
    this.note.focus();
  }

  async saveEpisode() {
    if (!this.detailTurn || this.byId('episode').hidden) return;
    const turnId = this.detailTurn.id;
    const button = this.byId('episode-save');
    button.disabled = true;
    try {
      const response = await fetch('/api/memory/episodes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turnId, title: this.byId('episode-title').value, summary: this.byId('episode-summary').value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The episode could not be saved.');
      if (this.detailId !== turnId) return;
      this.byId('episode-status').textContent = 'Saved to the memory library.';
    } catch (error) {
      if (this.detailId === turnId) this.byId('episode-status').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }
}
