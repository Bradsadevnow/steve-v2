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
const seconds = ms => `${Math.round(ms / 100) / 10} s`;

// Body parts in the order the timeline stacks them, top to bottom.
export const BODY_PARTS = [['gaze', 'Eyes'], ['brows', 'Brows'], ['face', 'Face'], ['head', 'Head'], ['torso', 'Body'], ['arms', 'Arms']];
const partName = new Map(BODY_PARTS);
const partList = regions => (regions || []).map(region => partName.get(region) || title(region)).join(', ');
const ran = cue => ['played', 'interrupted', 'playing'].includes(cue.status);
// When a move starts in the turn. A move tied to a sentence counts from that sentence's estimated start.
const startAt = cue => (cue.sentenceAtMs || 0) + (cue.startMs || 0);
// How late the stage started a move compared with its scheduled start. Only newer turns record this.
// Moves tied to a sentence follow the voice, not the estimate, so they have no lateness to report.
const lateness = cue => !cue.sentence && Number.isFinite(cue.playedAtMs) && Number.isFinite(cue.startMs)
  ? Math.max(0, cue.playedAtMs - cue.startMs) : null;
export const ON_TIME_MS = 250;

/** The most moves running at the same moment in one turn. */
export function peakOverlap(cues) {
  const edges = cues.filter(ran).filter(cue => Number.isFinite(cue.startMs) && Number.isFinite(cue.durationMs))
    .flatMap(cue => [[startAt(cue), 1], [startAt(cue) + cue.durationMs, -1]])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0;
  let peak = 0;
  for (const [, step] of edges) peak = Math.max(peak, now += step);
  return peak;
}

/** Stats for the new move system across a set of turns. */
export function movementStats(turns) {
  const cueSets = turns.map(turn => (turn.playback?.cues || []));
  const peaks = cueSets.map(peakOverlap).filter(peak => peak > 0);
  const moves = cueSets.flat().filter(ran);
  const timed = moves.filter(cue => lateness(cue) !== null);
  const held = moves.filter(cue => cue.holdMs > 0);
  return {
    turnsWithMoves: peaks.length,
    averagePeak: peaks.length ? Math.round(10 * peaks.reduce((sum, peak) => sum + peak, 0) / peaks.length) / 10 : null,
    peak: peaks.length ? Math.max(...peaks) : 0,
    stacked: peaks.filter(peak => peak > 1).length,
    timed: timed.length,
    onTime: timed.filter(cue => lateness(cue) <= ON_TIME_MS).length,
    waited: moves.filter(cue => cue.waitedFor?.length).length,
    held: held.length,
    averageHoldMs: held.length ? Math.round(held.reduce((sum, cue) => sum + cue.holdMs, 0) / held.length) : null,
    simple: moves.filter(cue => cue.independent === true).length,
    acted: moves.filter(cue => cue.independent === false).length,
  };
}

/** The set of moves a turn ran, ignoring order: two turns with the same pattern did the same thing. */
export const movePattern = turn => (turn.playback?.cues || []).filter(ran).map(cue => cue.id).sort().join('+');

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
    this.fields = new Map();
    this.turns = [];
    this.families = [];
    this.cueBands = new Map();
    this.cueRegions = new Map();
    this.stage = { stageReady: false, activeId: null, receipts: [] };
    this.replayButtons = [];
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
    const toggleTurns = this.byId('toggle-turns');
    const turnsBody = this.byId('turns-body');
    toggleTurns.addEventListener('click', () => {
      const expanded = turnsBody.hidden;
      turnsBody.hidden = !expanded;
      const label = expanded ? 'Minimize' : 'Expand';
      toggleTurns.textContent = label;
      toggleTurns.setAttribute('aria-label', `${label} turns`);
      toggleTurns.setAttribute('aria-expanded', String(expanded));
    });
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

  setCatalog({ cues = [] } = {}) {
    this.cueBands = new Map(cues.map(cue => [cue.id, cue.band]));
    this.cueRegions = new Map(cues.filter(cue => cue.regions).map(cue => [cue.id, cue.regions]));
    if (this.visible) {
      this.renderPlaybackSummary();
      this.renderTurnPlayback(this.selectedTurn);
    }
  }

  setPerformanceState(stage) {
    this.stage = stage;
    this.updateReplayControls();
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
    const status = this.byId('status');
    try {
      const data = await request();
      if (version !== this.listRequest) return;
      this.turns = data.turns;
      this.families = data.families;
      this.clipped = data.clipped;
      this.pin = data.feedbackTarget;
      this.updateTarget();
      this.render();
    } catch (error) {
      if (version === this.listRequest) status.textContent = error.message;
    }
  }

  render() {
    const committed = this.turns.filter(turn => turn.status === 'committed');
    const fit = committed.filter(turn => turn.ratings.appraisal === 'worked').length;
    const scored = fit + committed.filter(turn => turn.ratings.appraisal === 'needs_work').length;
    const recallWorked = committed.filter(turn => turn.ratings.recall === 'worked').length;
    const recallScored = recallWorked + committed.filter(turn => turn.ratings.recall === 'needs_work').length;
    const denied = committed.filter(turn => turn.gateDecision !== 'ACCEPT').length;
    const rejected = committed.reduce((sum, turn) => sum + (turn.rejectedCues || 0), 0);
    const repetitions = committed.reduce((result, turn, index) => {
      const earlier = committed[index + 1];
      if (!earlier || earlier.number + 1 !== turn.number) return result;
      // Repeating one simple move is normal now; the same whole pattern twice in a row is the repeat worth catching.
      const pattern = movePattern(turn);
      if (pattern && pattern === movePattern(earlier)) result.cues++;
      if (turn.recallRefs?.some(ref => earlier.recallRefs?.some(prior => ref.id === prior.id && ref.kind === prior.kind))) result.memories++;
      return result;
    }, { cues: 0, memories: 0 });
    this.byId('status').textContent = this.clipped ? 'Showing the 500 most recent turns.' : '';
    const moves = movementStats(committed);
    const stats = [
      ['Reaction fit', scored ? `${fit}/${scored} · ${Math.round(100 * fit / scored)}%` : 'Unrated', `${committed.length} committed turns`],
      ['Memory helped', recallScored ? `${recallWorked}/${recallScored}` : 'Unrated', `${committed.filter(turn => turn.recallCount > 0).length} turns recalled memory`],
      ['Validation', `${denied} adjusted or refused`, `${rejected} cue proposals rejected`],
      ['Avg. first text / commit', `${count(average(committed.map(turn => turn.firstTextMs)), ' ms')} / ${count(average(committed.map(turn => turn.commitMs)), ' ms')}`, `${committed.filter(turn => Number.isFinite(turn.firstTextMs)).length} first-text samples`],
      ['Avg. stage start', count(average(committed.map(turn => turn.playback?.firstPlayedMs)), ' ms'), 'From commit to stage confirmation'],
      ['Avg. tokens per call', `${count(average(committed.map(turn => turn.appraisalUsage?.total_tokens)))} / ${count(average(committed.map(turn => turn.usage?.total_tokens)))}`, 'Appraisal / composition'],
      ['Moves at once', moves.averagePeak === null ? '—' : `${moves.averagePeak} avg · ${moves.peak} peak`,
        `${moves.stacked} of ${moves.turnsWithMoves} turns stacked moves`],
      ['Stage timing', moves.timed ? `${moves.onTime}/${moves.timed} on time` : 'Not recorded yet',
        `${moves.waited} waited for a busy body part · ${moves.held} held${moves.averageHoldMs === null ? '' : `, avg ${seconds(moves.averageHoldMs)}`}`],
      ['Back-to-back reuse', `${repetitions.cues} pattern · ${repetitions.memories} memory`, 'Consecutive turns with the same set of moves or a shared recalled item'],
    ];
    const metrics = this.byId('metrics');
    metrics.innerHTML = '';
    for (const [label, value, description] of stats) {
      const card = this.element('div', undefined, 'card behavior-metric');
      card.append(this.element('h2', label), this.element('strong', value), this.element('span', description, 'subtext'));
      metrics.append(card);
    }
    this.renderPlaybackSummary();
    const selectedCell = this.renderHeatmap(committed);
    this.renderTurnList();
    return selectedCell;
  }

  matchesCell(turn) {
    return !this.cell || (turn.status === 'committed' && turn.reaction === this.cell.reaction && turn.intensity === this.cell.intensity);
  }

  cellLabel() {
    const family = this.families.find(item => item.id === this.cell.reaction);
    return `${family?.label || title(this.cell.reaction)} ${this.cell.intensity}/5`;
  }

  cueBand(cue) {
    const regions = cue.regions || this.cueRegions.get(cue.id);
    if (regions?.length) return partList(regions);
    const band = cue.band || this.cueBands.get(cue.id);
    return band ? title(band) : '';
  }

  renderPlaybackSummary() {
    const expanded = Boolean(this.cell);
    this.byId('grid').dataset.selection = String(expanded);
    this.byId('playback-label').hidden = expanded;
    const turns = this.turns.filter(turn => turn.status === 'committed' && this.matchesCell(turn));
    const scope = this.cell ? this.cellLabel() : 'All reactions';
    this.byId('scope').textContent = `${scope} · ${turns.length} ${turns.length === 1 ? 'turn' : 'turns'}`;
    const mood = this.byId('mood');
    mood.innerHTML = '';
    const recent = turns.filter(turn => turn.affectAfter?.mood).slice(0, expanded ? 6 : 4).reverse();
    if (recent.length) {
      const points = this.element('div', undefined, 'behavior-mood-trend');
      for (const turn of recent) {
        const point = this.element('span', title(turn.affectAfter.mood), 'behavior-chip');
        point.title = turnLabel(turn.number);
        points.append(point);
      }
      mood.append(this.element('p', expanded ? 'Recent mood · oldest to newest' : 'Recent mood', 'subtext'), points);
    } else mood.append(this.element('p', expanded ? 'No mood history in this selection.' : 'No mood history yet.', 'subtext'));
    const kinds = movementStats(turns);
    const kindLine = kinds.simple || kinds.acted ? ` · ${kinds.simple} simple · ${kinds.acted} acted` : '';
    this.byId('playback').textContent = playbackCounts(turns) ? playbackCounts(turns) + kindLine : (expanded ? 'No stage cues in this selection.' : 'No stage cues yet.');

    const list = this.byId('cue-mix');
    list.innerHTML = '';
    list.hidden = !expanded;
    if (!expanded) return;
    const mix = new Map();
    for (const turn of turns) {
      for (const cue of turn.playback?.cues || []) {
        if (cue.status !== 'played') continue;
        const entry = mix.get(cue.id) || { label: cue.label || title(cue.id), band: this.cueBand(cue), plays: 0 };
        entry.plays++;
        mix.set(cue.id, entry);
      }
    }
    for (const { label, band, plays } of [...mix.values()].sort((a, b) => b.plays - a.plays || a.label.localeCompare(b.label))) {
      const row = this.element('li');
      const text = this.element('span', label);
      if (band) text.append(this.element('small', band, 'subtext'));
      row.append(text, this.element('strong', `×${plays}`));
      list.append(row);
    }
  }

  renderHeatmap(turns) {
    const table = this.byId('heatmap');
    let selectedCell;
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
        const selected = this.cell?.reaction === family.id && this.cell.intensity === intensity;
        button.setAttribute('aria-pressed', String(selected));
        if (selected) selectedCell = button;
        button.addEventListener('click', () => this.selectCell({ reaction: family.id, intensity }));
        cell.append(button);
        row.append(cell);
      }
      body.append(row);
    }
    table.append(head, body);
    return selectedCell;
  }

  selectCell(cell) {
    this.cell = cell;
    this.limit = 30;
    this.selectedTurn = null;
    this.render()?.focus({ preventScroll: true });
  }

  renderTurnList() {
    const turns = this.turns.filter(turn => this.matchesCell(turn));
    const displayed = turns.slice(0, this.limit);
    this.selectedTurn = displayed.find(turn => turn.id === this.selectedTurn?.id) || (this.cell ? displayed[0] : null);
    const list = this.byId('turn-list');
    list.innerHTML = '';
    this.byId('turns-title').textContent = `${this.cell ? this.cellLabel() : 'Turns'} · ${turns.length}`;
    this.byId('reset-cell').hidden = !this.cell;
    this.byId('show-more').hidden = turns.length <= this.limit;
    if (!turns.length) list.append(this.element('p', this.cell ? 'No turns in this selection.' : 'No turns recorded yet.', 'subtext'));
    for (const turn of displayed) {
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
      row.setAttribute('aria-pressed', String(turn.id === this.selectedTurn?.id));
      row.addEventListener('click', () => {
        this.selectedTurn = turn;
        for (const button of list.children) button.setAttribute('aria-pressed', String(button === row));
        this.renderTurnPlayback(turn);
      });
      list.append(row);
    }
    this.renderTurnPlayback(this.selectedTurn);
  }

  renderTurnPlayback(turn) {
    const panel = this.byId('turn-playback');
    panel.innerHTML = '';
    this.replayButtons = [];
    if (!turn) {
      panel.append(this.element('p', 'Select a turn to inspect its stage cues.', 'subtext'));
      this.updateReplayControls();
      return;
    }
    const actions = this.element('div', undefined, 'row');
    const details = this.element('button', 'Turn details', 'btn quiet sm');
    details.type = 'button';
    details.addEventListener('click', () => this.openDetail(turn.id));
    const cues = turn.playback?.cues || [];
    const played = cues.filter(cue => cue.status === 'played');
    if (played.length > 1 || (played.length === 1 && played[0].startMs > 0)) {
      actions.append(this.replayButton('Replay sequence', turn));
    }
    actions.append(details);
    const header = this.element('div', undefined, 'behavior-heading');
    header.append(this.element('h3', turnLabel(turn.number)), actions);
    panel.append(header);
    if (turn.affectAfter?.mood) {
      const after = title(turn.affectAfter.mood);
      const before = turn.affectBefore?.mood ? title(turn.affectBefore.mood) : null;
      panel.append(this.element('p', `Mood · ${before && before !== after ? `${before} → ` : ''}${after}`, 'subtext'));
    }
    if (turn.stimulus) panel.append(this.element('p', turn.stimulus, 'behavior-turn-prompt'));
    if (!cues.length) panel.append(this.element('p', 'No stage cues recorded for this turn.', 'subtext'));
    else panel.append(this.laneTimeline(cues));
    if (turn.rejectedCues) panel.append(this.element('p', `${turn.rejectedCues} proposed ${turn.rejectedCues === 1 ? 'move was' : 'moves were'} rejected before the stage.`, 'subtext'));
    const list = this.element('ul', undefined, 'behavior-cue-timeline');
    for (const cue of cues) {
      const item = this.element('li');
      const name = cue.label || title(cue.id);
      const label = this.element('div');
      label.append(this.element('strong', name));
      const description = [this.cueBand(cue), Number.isFinite(cue.intensity) ? `${Math.round(cue.intensity * 100)}% strength` : '',
        cue.sentence ? `sentence ${cue.sentence}${cue.startMs ? `, +${cue.startMs / 1000} s in` : ''}`
          : Number.isFinite(cue.startMs) ? `+${cue.startMs / 1000} s start` : '',
        Number.isFinite(cue.durationMs) ? `${cue.durationMs / 1000} s long` : '',
        cue.holdMs > 0 ? `held ${seconds(cue.holdMs)}` : '', cue.timing ? `asked to start ${cue.timing === 'then' ? 'after the last move' : 'with the last move'}` : '',
        cue.waitedFor?.length ? `waited ${seconds(cue.startMs - cue.requestedStartMs)} for ${partList(cue.waitedFor).toLowerCase()}` : '',
        lateness(cue) > ON_TIME_MS ? `stage started ${seconds(lateness(cue))} late` : '', title(cue.status)];
      label.append(this.element('div', description.filter(Boolean).join(' · '), 'subtext'));
      item.append(label);
      if (cue.status === 'played') item.append(this.replayButton('Replay', turn, cue));
      list.append(item);
    }
    if (cues.length) panel.append(list);
    this.updateReplayControls();
  }

  /** One row per body part; each move is a bar, its hold a bright plateau, and a faint ghost marks where Steve asked for a delayed move. */
  laneTimeline(cues) {
    const ends = cues.flatMap(cue => [startAt(cue) + (cue.durationMs || 0),
      (cue.sentenceAtMs || 0) + (cue.requestedStartMs ?? 0) + (cue.durationMs || 0)]);
    const spanMs = Math.max(1000, Math.ceil(Math.max(...ends) / 500) * 500);
    const pct = ms => `${(100 * ms / spanMs).toFixed(2)}%`;
    const used = new Set(cues.flatMap(cue => cue.regions || this.cueRegions.get(cue.id) || []));
    const rows = BODY_PARTS.filter(([region]) => used.has(region));
    const chart = this.element('div', undefined, 'behavior-lanes');
    chart.setAttribute('role', 'img');
    chart.setAttribute('aria-label', `Timeline of ${cues.length} ${cues.length === 1 ? 'move' : 'moves'} over ${seconds(spanMs)}: `
      + cues.map(cue => `${cue.label || title(cue.id)} on ${partList(cue.regions).toLowerCase() || 'the stage'} at ${seconds(startAt(cue))}`).join('; '));
    const axis = this.element('div', undefined, 'behavior-lane-axis');
    for (let ms = 0; ms <= spanMs; ms += 500) {
      const tick = this.element('span', ms % 1000 === 0 ? `${ms / 1000}s` : '', ms % 1000 === 0 ? 'major' : undefined);
      tick.style.left = pct(ms);
      axis.append(tick);
    }
    for (const [region, name] of rows) {
      const row = this.element('div', undefined, 'behavior-lane');
      row.append(this.element('span', name, 'behavior-lane-label'));
      const track = this.element('div', undefined, 'behavior-lane-track');
      for (const cue of cues.filter(item => (item.regions || this.cueRegions.get(item.id) || []).includes(region))) {
        const label = cue.label || title(cue.id);
        const duration = cue.durationMs || 0;
        if (Number.isFinite(cue.requestedStartMs) && cue.startMs > cue.requestedStartMs) {
          const ghost = this.element('div', undefined, 'behavior-move-ghost');
          ghost.style.left = pct((cue.sentenceAtMs || 0) + cue.requestedStartMs);
          ghost.style.width = pct(duration);
          ghost.title = `${label} was asked for at ${seconds(cue.requestedStartMs)}`;
          track.append(ghost);
        }
        const bar = this.element('div', undefined, 'behavior-move');
        bar.dataset.status = cue.status || 'selected';
        bar.dataset.kind = cue.independent === false ? 'acted' : cue.independent ? 'simple' : 'unknown';
        bar.style.left = pct(startAt(cue));
        bar.style.width = pct(duration);
        if (cue.holdMs > 0 && Number.isFinite(cue.enterMs) && duration) {
          const hold = this.element('span', undefined, 'behavior-move-hold');
          hold.style.left = `${(100 * cue.enterMs / duration).toFixed(2)}%`;
          hold.style.width = `${(100 * cue.holdMs / duration).toFixed(2)}%`;
          bar.append(hold);
        }
        bar.append(this.element('span', label, 'behavior-move-label'));
        bar.title = [label, `${seconds(startAt(cue))} → ${seconds(startAt(cue) + duration)}`,
          cue.sentence ? `sentence ${cue.sentence}` : null,
          cue.holdMs > 0 ? `held ${seconds(cue.holdMs)}` : null,
          cue.waitedFor?.length ? `waited for ${partList(cue.waitedFor).toLowerCase()}` : null, title(cue.status)].filter(Boolean).join(' · ');
        track.append(bar);
      }
      row.append(track);
      chart.append(row);
    }
    chart.append(axis);
    return chart;
  }

  replayButton(label, turn, cue) {
    const button = this.element('button', label, 'btn quiet sm');
    button.type = 'button';
    if (cue) button.setAttribute('aria-label', `Replay ${cue.label || title(cue.id)}`);
    button.addEventListener('click', () => this.replayTurn(turn, cue));
    this.replayButtons.push(button);
    return button;
  }

  updateReplayControls() {
    for (const button of this.replayButtons) {
      button.disabled = !this.stage.stageReady || Boolean(this.stage.activeId) || this.replayPending === true;
    }
    const status = this.byId('replay-status');
    let message = this.replayError;
    const receipt = this.stage.receipts.find(item => item.id === this.replay?.id);
    if (this.replayPending) message = 'Sending replay to the stage…';
    else if (receipt?.reason) message = `${this.replay.label} · ${receipt.reason}`;
    else if (receipt?.id && receipt.id === this.stage.activeId) message = `Replaying ${this.replay.label}…`;
    else if (receipt?.cues.every(cue => cue.status === 'played')) message = `Replayed ${this.replay.label}.`;
    else if (receipt) message = `${this.replay.label} · ${playbackCounts([{ playback: receipt }])}`;
    status.textContent = message || (this.replayButtons.length
      ? !this.stage.stageReady ? 'Open Steve’s stage to replay.' : this.stage.activeId ? 'Stage busy.' : 'Replay plays on the live stage.' : '');
  }

  async replayTurn(turn, cue) {
    if (!this.stage.stageReady || this.stage.activeId || this.replayPending) return;
    this.replayPending = true;
    this.replayError = '';
    this.replay = null;
    this.updateReplayControls();
    try {
      const { id } = await request(`/${turn.id}/replay`, cue ? { cueIndex: cue.index } : {});
      this.replay = { id, label: cue ? cue.label || title(cue.id) : `${turnLabel(turn.number)}’s sequence` };
    } catch (error) {
      this.replayError = error.message;
    } finally {
      this.replayPending = false;
      this.updateReplayControls();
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
        recall.mood ? `Mood tint · ${recall.mood.tilt > 0 ? `up to ×${(1 + recall.mood.tilt).toFixed(2)}${recall.mood.feeling ? ` (${recall.mood.feeling})` : ''}` : 'resting'}` : null,
        ...recall.selected.map(item => {
          const reaction = item.bucket === 'primary' ? recall.primaryReaction : item.bucket === 'secondary' ? recall.secondaryReaction : null;
          return [`${title(item.kind)} #${item.id}`, reaction ? `${item.bucket === 'primary' ? 'Main feeling' : 'Second feeling'} · ${title(reaction)}` : item.bucket === 'topic' ? 'On topic' : item.bucket === 'cross' ? 'Cross-emotion match' : item.bucket ? 'Context match' : null,
            `${item.matches + (item.keywordMatches || 0)} word matches`, item.similarity == null ? null : `${Math.round(item.similarity * 100)}% semantic similarity`,
            item.moodMatch > 0 ? `${Math.round(item.moodMatch * 100)}% mood match` : null,
          ].filter(Boolean).join(' · ') + (item.text ? `\n${item.text}` : '');
        }),
      ].filter(Boolean));
      const composition = find('composition');
      if (composition) section('Response', [
        `${composition.model || 'Model unavailable'} · ${composition.promptVersion} · Thinking ${composition.enableThinking ? 'on' : 'off'}`,
        `${count(composition.firstTextMs, ' ms')} to first text · ${count(composition.durationMs, ' ms')} in composition · ${count(composition.usage?.total_tokens, ' tokens')}`,
      ]);
      const gate = find('gate');
      if (gate) section('Validation', [`${title(gate.decision)} · ${gate.reason}`,
        ...(gate.acceptedPose ? [`Reply pose · ${title(gate.acceptedPose)}`] : []), ...gate.rejectedCues]);
      const stagePose = find('stage_pose');
      const playback = find('performance');
      if (gate || playback) section('Stage cues', [
        stagePose?.status === 'overridden' ? `Manual override kept ${title(stagePose.activePose)} active.` : null,
        playback?.reason,
        ...(playback?.cues || gate?.cues || []).map(cue => `${cue.label || title(cue.id)} · ${title(cue.status || 'selected')} · ${cue.intensity ?? 'default'} intensity`),
        !playback && !gate?.cues.length ? 'No expression cues selected.' : null,
      ].filter(Boolean));
      const voice = find('voice');
      if (voice) {
        const labels = {
          played: 'Stage confirmed', interrupted: 'Cut off during phrase',
          unconfirmed: 'Playback unconfirmed', unplayed: 'Playback unconfirmed',
          unspoken: 'Stopped before playback was confirmed', failed: 'Voice generation failed',
        };
        section('Voice playback', [
          voice.outcome === 'fallback' ? 'Switched to clip voice.' : voice.reason,
          ...(voice.phrases || []).map(phrase => `${labels[phrase.status] || title(phrase.status)} · ${phrase.text}`),
        ].filter(Boolean));
      }
      const commit = find('commit');
      if (commit) section('Persistent mood', [
        `${title(commit.affectBefore.mood)} → ${title(commit.affectAfter.mood)}`,
        ...Object.entries(AFFECT_STATS).map(([key, { label }]) =>
          `${label} · ${commit.affectBefore[key].toFixed(2)} → ${commit.affectAfter[key].toFixed(2)}`),
      ]);
      const interrupted = find('cancelled') || find('failed');
      if (interrupted && interrupted.reason !== gate?.reason) section('Attempt ended', [interrupted.reason]);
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
