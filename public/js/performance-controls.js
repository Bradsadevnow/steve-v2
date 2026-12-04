const GROUPS = {
  Face: ['face'],
  Gaze: ['gaze'],
  Body: ['head', 'torso', 'arms'],
};

const STATUS_LABELS = {
  queued: 'Queued', playing: 'Playing', played: 'Played', interrupted: 'Interrupted', skipped: 'Skipped',
};

export class PerformanceControls {
  constructor(document, send) {
    this.document = document;
    this.send = send;
    const get = id => document.getElementById(id);
    this.family = get('reaction-family');
    this.cueList = get('reaction-cues');
    this.intensity = get('cue-intensity');
    this.intensityValue = get('cue-intensity-value');
    this.timing = get('cue-timing');
    this.testButton = get('test-cue');
    this.addButton = get('add-cue');
    this.playButton = get('play-cues');
    this.stopButton = get('stop-cues');
    this.stopRehearsal = get('stop-rehearsal');
    this.sequence = get('cue-sequence');
    this.sequenceActions = get('sequence-actions');
    this.status = get('cue-stage-status');
    this.error = get('cue-error');
    this.receipts = get('cue-receipts');
    this.queue = [];
    this.catalog = { families: [], cues: [] };
    this.state = { stageReady: false, activeId: null, receipts: [] };

    this.family.addEventListener('change', () => this.renderCues());
    this.intensity.addEventListener('input', () => { this.intensityValue.textContent = `${this.intensity.value}%`; });
    this.testButton.addEventListener('click', () => {
      if (this.selected) this.play([{ id: this.selected.id, intensity: this.readIntensity(), startMs: 0 }]);
    });
    this.addButton.addEventListener('click', () => this.addCue());
    this.playButton.addEventListener('click', () => this.play(this.queue));
    this.stopButton.addEventListener('click', () => send({ type: 'performance_stop' }));
    this.stopRehearsal.addEventListener('click', () => send({ type: 'performance_stop' }));
    get('clear-cues').addEventListener('click', () => {
      this.queue = [];
      this.renderSequence();
    });
    this.renderButtons();
  }

  setCatalog(catalog = { families: [], cues: [] }) {
    const previous = this.family.value;
    this.catalog = catalog;
    this.family.innerHTML = '';
    for (const family of catalog.families) {
      const option = this.document.createElement('option');
      option.textContent = family.label;
      option.value = family.id;
      this.family.append(option);
    }
    this.family.value = catalog.families.some(family => family.id === previous) ? previous : catalog.families[0]?.id || '';
    this.renderCues();
  }

  renderCues() {
    const family = this.catalog.families.find(item => item.id === this.family.value);
    const cues = this.catalog.cues.filter(cue => family?.cueIds.includes(cue.id));
    const selected = cues.find(cue => cue.id === this.selected?.id) ?? cues[0];
    if (this.selected !== selected) this.selectCue(selected);
    this.cueList.innerHTML = '';
    for (const [label, lanes] of Object.entries(GROUPS)) {
      const groupCues = cues.filter(cue => lanes.includes(cue.lane));
      if (!groupCues.length) continue;
      const group = this.document.createElement('section');
      const heading = this.document.createElement('h3');
      heading.className = 'field-label';
      heading.textContent = label;
      const row = this.document.createElement('div');
      row.className = 'row';
      for (const cue of groupCues) {
        const button = this.document.createElement('button');
        button.type = 'button';
        button.className = 'seg-btn';
        button.dataset.cue = cue.id;
        button.textContent = cue.label;
        button.title = cue.description || cue.label;
        button.addEventListener('click', () => { if (this.selected !== cue) this.selectCue(cue); this.renderButtons(); });
        row.append(button);
      }
      group.append(heading, row);
      this.cueList.append(group);
    }
    this.renderButtons();
  }

  selectCue(cue) {
    this.selected = cue;
    this.intensity.min = String(Math.round((cue?.intensity?.min ?? 0.1) * 100));
    this.intensity.max = String(Math.round((cue?.intensity?.max ?? 1) * 100));
    this.intensity.value = String(Math.round((cue?.intensity?.default ?? 0.7) * 100));
    this.intensityValue.textContent = `${this.intensity.value}%`;
  }

  readIntensity() {
    return Number(this.intensity.value) / 100;
  }

  addCue() {
    if (!this.selected || this.queue.length >= 6) return;
    const previous = this.queue.at(-1);
    const requestedStart = previous ? previous.startMs + (this.timing.value === 'after' ? previous.durationMs : 0) : 0;
    const occupied = this.selected.regions ?? [this.selected.lane];
    const overlappingRegions = this.queue.filter(cue => (cue.regions ?? [cue.lane]).some(region => occupied.includes(region)));
    const startMs = Math.max(requestedStart, ...overlappingRegions.map(cue => cue.startMs + cue.durationMs));
    if (startMs > 5000) {
      this.showError('Keep the start of each cue within five seconds.');
      return;
    }
    this.showError('');
    this.queue.push({ ...this.selected, intensity: this.readIntensity(), startMs });
    this.renderSequence();
  }

  renderSequence() {
    this.sequence.innerHTML = '';
    for (const cue of this.queue) {
      const item = this.document.createElement('li');
      item.textContent = `${cue.label} · ${cue.startMs / 1000}s · ${Math.round(cue.intensity * 100)}%`;
      this.sequence.append(item);
    }
    this.sequence.hidden = this.sequenceActions.hidden = !this.queue.length;
    this.renderButtons();
  }

  play(cues) {
    if (!this.state.stageReady || !cues.length) return;
    this.showError('');
    this.send({ type: 'performance_play', cues: cues.map(({ id, intensity, startMs }) => ({ id, intensity, startMs })) });
  }

  renderButtons() {
    for (const button of this.cueList.querySelectorAll('[data-cue]')) {
      const selected = button.dataset.cue === this.selected?.id;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('active', selected);
    }
    this.testButton.disabled = !this.selected || !this.state.stageReady;
    this.addButton.disabled = !this.selected || this.queue.length >= 6;
    this.playButton.disabled = !this.queue.length || !this.state.stageReady;
    this.stopButton.disabled = this.stopRehearsal.disabled = !this.state.activeId;
  }

  showError(message) {
    this.error.hidden = !message;
    this.error.textContent = message;
  }

  setState(state) {
    this.state = state;
    const active = state.receipts.find(receipt => receipt.id === state.activeId);
    const playing = active?.cues.filter(cue => cue.status === 'playing').map(cue => cue.label).join(', ');
    this.status.textContent = playing ? `Playing ${playing}` : active ? 'Waiting for stage…' : state.stageReady ? 'Stage ready' : 'Open Steve’s stage to test a cue.';
    this.renderButtons();
    this.receipts.innerHTML = '';
    for (const receipt of state.receipts) {
      const row = this.document.createElement('div');
      row.className = 'item-row';
      const summary = this.document.createElement('div');
      summary.textContent = receipt.cues.map(cue => `${cue.label} — ${STATUS_LABELS[cue.status]}`).join(' · ');
      const detail = this.document.createElement('div');
      detail.className = 'subtext';
      detail.textContent = [new Date(receipt.timestamp).toLocaleTimeString(), receipt.reason].filter(Boolean).join(' · ');
      row.append(summary, detail);
      this.receipts.append(row);
    }
  }
}
