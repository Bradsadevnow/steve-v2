const STATUS_LABELS = {
  queued: 'Queued', playing: 'Playing', played: 'Played', interrupted: 'Interrupted', skipped: 'Skipped',
};

export class PerformanceControls {
  constructor(document, send) {
    this.document = document;
    this.send = send;
    const get = id => document.getElementById(id);
    this.family = get('reaction-family');
    this.bodyPart = get('cue-body-part');
    this.cueDetail = get('cue-detail');
    this.cueList = get('reaction-cues');
    this.intensity = get('cue-intensity');
    this.intensityValue = get('cue-intensity-value');
    this.hold = get('cue-hold');
    this.holdField = get('cue-hold-field');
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
    this.bodyPart.addEventListener('change', () => this.renderCues());
    this.intensity.addEventListener('input', () => { this.intensityValue.textContent = `${this.intensity.value}%`; });
    this.testButton.addEventListener('click', () => {
      const cue = this.readCue();
      if (cue) this.play([{ ...cue, startMs: 0 }]);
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
    this.catalog = catalog;
    this.hold.max = String(catalog.maxHoldMs ?? '');
    this.bodyParts = catalog.bodyParts ?? [...new Set(catalog.cues.map(cue => cue.lane))].map(id => ({
      id, label: id[0].toUpperCase() + id.slice(1),
      cueIds: catalog.cues.filter(cue => (cue.regions ?? [cue.lane]).includes(id)).map(cue => cue.id),
    }));
    const independent = catalog.cues.some(cue => cue.independent) ? [{ id: 'independent', label: 'Independent moves' }] : [];
    this.setOptions(this.family, [{ id: '*', label: 'All movements' }, ...independent, ...catalog.families], catalog.families[0]?.id ?? '*');
    this.setOptions(this.bodyPart, [{ id: '*', label: 'All body parts' }, ...this.bodyParts], '*');
    this.renderCues();
  }

  setOptions(select, items, fallback) {
    const previous = select.value;
    select.innerHTML = '';
    for (const item of items) {
      const option = this.document.createElement('option');
      option.textContent = item.label;
      option.value = item.id;
      select.append(option);
    }
    select.value = items.some(item => item.id === previous) ? previous : fallback;
  }

  renderCues() {
    const family = this.catalog.families.find(item => item.id === this.family.value);
    const part = this.bodyParts.find(item => item.id === this.bodyPart.value);
    const cues = this.catalog.cues.filter(cue => (this.family.value !== 'independent' || cue.independent)
      && (!family || family.cueIds.includes(cue.id)) && (!part || part.cueIds.includes(cue.id)));
    const selected = cues.find(cue => cue.id === this.selected?.id) ?? cues[0];
    if (this.selected !== selected) this.selectCue(selected);
    this.cueList.innerHTML = '';
    for (const groupPart of part ? [part] : this.bodyParts) {
      const groupCues = part ? cues : cues.filter(cue => cue.lane === groupPart.id);
      if (!groupCues.length) continue;
      const group = this.document.createElement('section');
      const heading = this.document.createElement('h3');
      heading.className = 'field-label';
      heading.textContent = groupPart.label;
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
    if (!cues.length) {
      const empty = this.document.createElement('p');
      empty.className = 'subtext';
      empty.textContent = 'No cues match both filters.';
      this.cueList.append(empty);
    }
    this.renderButtons();
  }

  selectCue(cue) {
    this.selected = cue;
    this.intensity.min = String(Math.round((cue?.intensity?.min ?? 0.1) * 100));
    this.intensity.max = String(Math.round((cue?.intensity?.max ?? 1) * 100));
    this.intensity.value = String(Math.round((cue?.intensity?.default ?? 0.7) * 100));
    this.intensityValue.textContent = `${this.intensity.value}%`;
    this.hold.value = '';
    this.holdField.hidden = !cue?.holdTiming;
    this.cueDetail.hidden = !cue;
    if (cue) {
      const parts = this.bodyParts.filter(part => part.cueIds.includes(cue.id)).map(part => part.label);
      this.cueDetail.textContent = [cue.description || cue.label, parts.join(', '), `${cue.durationMs / 1000}s`].filter(Boolean).join(' · ');
    }
  }

  readCue() {
    if (!this.selected) return null;
    const cue = { ...this.selected, intensity: Number(this.intensity.value) / 100 };
    if (!cue.holdTiming || this.hold.value === '') return cue;
    const holdMs = Number(this.hold.value);
    if (!Number.isInteger(holdMs) || holdMs < 0 || holdMs > this.catalog.maxHoldMs) {
      this.showError(`Enter a hold between 0 and ${this.catalog.maxHoldMs} ms.`);
      return null;
    }
    return { ...cue, holdMs, durationMs: cue.holdTiming.enterMs + holdMs + cue.holdTiming.exitMs };
  }

  addCue() {
    if (this.queue.length >= 6) return;
    const next = this.readCue();
    if (!next) return;
    const previous = this.queue.at(-1);
    const requestedStart = previous ? previous.startMs + (this.timing.value === 'after' ? previous.durationMs : 0) : 0;
    const regions = cue => cue.occupiedRegions ?? cue.regions ?? [cue.lane];
    const occupied = regions(next);
    const overlappingRegions = this.queue.filter(cue => regions(cue).some(region => occupied.includes(region)));
    const startMs = Math.max(requestedStart, ...overlappingRegions.map(cue => cue.startMs + cue.durationMs));
    if (startMs > 5000) {
      this.showError('Keep the start of each cue within five seconds.');
      return;
    }
    this.showError('');
    this.queue.push({ ...next, startMs });
    this.renderSequence();
  }

  renderSequence() {
    this.sequence.innerHTML = '';
    for (const cue of this.queue) {
      const item = this.document.createElement('li');
      item.textContent = `${cue.label} · ${cue.startMs / 1000}s · ${Math.round(cue.intensity * 100)}%${cue.holdMs === undefined ? '' : ` · ${cue.holdMs} ms hold`}`;
      this.sequence.append(item);
    }
    this.sequence.hidden = this.sequenceActions.hidden = !this.queue.length;
    this.renderButtons();
  }

  play(cues) {
    if (!this.state.stageReady || !cues.length) return;
    this.showError('');
    this.send({ type: 'performance_play', cues: cues.map(({ id, intensity, startMs, holdMs }) => ({ id, intensity, startMs, holdMs })) });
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
