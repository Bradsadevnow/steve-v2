import { sparkleMotion } from './sparkle.js';
const ACTOR_LABELS = { steve: 'Steve', girl: 'Girl', carol: 'Carol', guest: 'Carol' };
const ACTOR_CYCLE = ['steve', 'girl', 'carol'];
function actorLabel(actorId) {
  return ACTOR_LABELS[actorId] || actorId || 'Steve';
}

const STATUS_LABELS = {
  queued: 'Queued', playing: 'Playing', played: 'Played', interrupted: 'Interrupted', skipped: 'Skipped',
};
// Matches the stage's generous limits (MAX_PERFORMANCE_CUES, MAX_CUE_START_MS in server/reactions.mjs).
const QUEUE_LIMIT = 60;
const LATEST_START_MS = 20000;
const STACK_PX = 30;
const DRAG_STEP_MS = 100;
const seconds = ms => Number((ms / 1000).toFixed(3));

/** Preview the stage's timing for absolute starts, including moves that share a body part. */
function scheduleRehearsal(queue) {
  const entries = queue.map(cue => ({ ...cue, startMs: cue.requestedStartMs }));
  const ends = new Map();
  for (const cue of [...entries].sort((a, b) => a.startMs - b.startMs)) {
    const actor = cue.actor || 'steve';
    const regions = (cue.occupiedRegions ?? cue.regions ?? [cue.lane]).map(region => `${actor}:${region}`);
    cue.startMs = Math.max(cue.startMs, ...regions.map(region => ends.get(region) ?? 0));
    if (cue.startMs > LATEST_START_MS) throw new Error(`A move would start after ${seconds(LATEST_START_MS)} seconds. Try moving an earlier cue.`);
    for (const region of regions) ends.set(region, cue.startMs + cue.durationMs);
  }
  return entries;
}

export class PerformanceControls {
  constructor(document, send) {
    this.document = document;
    this.send = send;
    const get = id => document.getElementById(id);
    this.family = get('reaction-family');
    this.bodyPart = get('cue-body-part');
    this.bodyPills = get('cue-body-pills');
    this.selectedActor = 'steve';
    this.actorCapabilities = new Map();
    this.cueName = get('cue-name');
    this.cueDetail = get('cue-detail');
    this.cueList = get('reaction-cues');
    this.adjust = get('cue-adjust');
    this.intensity = get('cue-intensity');
    this.intensityValue = get('cue-intensity-value');
    this.hold = get('cue-hold');
    this.holdField = get('cue-hold-field');
    this.timing = get('cue-timing');
    this.timingField = get('cue-timing-field');
    this.testButton = get('test-cue');
    this.addButton = get('add-cue');
    this.playButton = get('play-cues');
    this.stopButton = get('stop-cues');
    this.stopRehearsal = get('stop-rehearsal');
    this.sequence = get('cue-sequence');
    this.sequenceActions = get('sequence-actions');
    this.timeline = get('cue-timeline');
    this.axis = get('cue-timeline-axis');
    this.timelineEmpty = get('cue-timeline-empty');
    this.timelineHelp = get('cue-timeline-help');
    this.count = get('cue-count');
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
      this.setQueue([]);
      this.addButton.focus({ preventScroll: true });
    });
    this.renderSequence();
  }

  setCatalog(catalog = { families: [], cues: [] }) {
    this.catalog = catalog;
    this.hold.max = String(catalog.maxHoldMs ?? '');
    this.bodyParts = catalog.bodyParts ?? [...new Set(catalog.cues.map(cue => cue.lane))].map(id => ({
      id, label: id[0].toUpperCase() + id.slice(1),
      cueIds: catalog.cues.filter(cue => (cue.regions ?? [cue.lane]).includes(id)).map(cue => cue.id),
    }));
    const independent = catalog.cues.some(cue => cue.independent) ? [{ id: 'independent', label: 'Independent moves' }] : [];
    this.setOptions(this.family, [{ id: '*', label: 'All reactions' }, ...independent, ...catalog.families], '*');
    this.setOptions(this.bodyPart, [{ id: '*', label: 'All body parts' }, ...this.bodyParts], '*');
    this.renderBodyPills();
    this.renderCues();
  }

  setActorCapabilities(actorId, capabilities = null) {
    if (!capabilities) this.actorCapabilities.delete(actorId);
    else this.actorCapabilities.set(actorId, capabilities);
    if (this.selectedActor === actorId) this.renderCues();
  }

  renderBodyPills() {
    if (!this.bodyPills) return;
    const isCustomActor = this.actorCapabilities.has(this.selectedActor);
    this.bodyPills.hidden = isCustomActor;
    if (isCustomActor) return;
    this.bodyPills.innerHTML = '';
    const items = [{ id: '*', label: 'All' }, ...(this.bodyParts || [])];
    const current = this.bodyPart.value || '*';
    for (const item of items) {
      const pill = this.button(item.label, `cue-body-pill${current === item.id ? ' active' : ''}`, () => {
        this.bodyPart.value = item.id;
        this.renderBodyPills();
        this.renderCues();
      });
      pill.setAttribute('aria-pressed', String(current === item.id));
      this.bodyPills.append(pill);
    }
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
    const customCaps = this.actorCapabilities.get(this.selectedActor);
    this.renderBodyPills();
    if (customCaps) {
      const selected = customCaps.find(c => c.id === this.selected?.id) ?? customCaps[0];
      if (this.selected !== selected) this.selectCue(selected);
      this.cueList.innerHTML = '';
      const group = this.document.createElement('section');
      const heading = this.document.createElement('h3');
      heading.className = 'reaction-group-title';
      heading.textContent = `${actorLabel(this.selectedActor)} actions`;
      const row = this.document.createElement('div');
      row.className = 'reaction-move-list';
      for (const cue of customCaps) {
        const button = this.button(cue.label, 'reaction-move', () => {
          if (this.selected !== cue) this.selectCue(cue);
          this.renderButtons();
        });
        button.dataset.cue = cue.id;
        button.dataset.lane = cue.lane || 'body';
        button.title = `${cue.description || cue.label} · Double-click or drag to add`;
        button.addEventListener('dblclick', () => {
          const move = this.readCue(cue);
          if (move) this.addCue(move);
        });
        this.makeDraggable(button, () => {
          const move = this.readCue(cue);
          return move && { move, offsetMs: 0 };
        });
        row.append(button);
      }
      group.append(heading, row);
      this.cueList.append(group);
      this.renderButtons();
      return;
    }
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
      heading.className = 'reaction-group-title';
      heading.textContent = groupPart.label;
      const row = this.document.createElement('div');
      row.className = 'reaction-move-list';
      for (const cue of groupCues) {
        const button = this.button(cue.label, 'reaction-move', () => {
          if (this.selected !== cue) this.selectCue(cue);
          this.renderButtons();
        });
        button.dataset.cue = cue.id;
        button.dataset.lane = cue.lane;
        button.title = `${cue.description || cue.label} · Double-click or drag to add`;
        button.addEventListener('dblclick', () => {
          const move = this.readCue(cue);
          if (move) this.addCue(move);
        });
        this.makeDraggable(button, () => {
          const move = this.readCue(cue);
          return move && { move, offsetMs: 0 };
        });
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
    this.cueName.textContent = cue?.label || 'Choose a move';
    this.intensity.min = String(Math.round((cue?.intensity?.min ?? 0.1) * 100));
    this.intensity.max = String(Math.round((cue?.intensity?.max ?? 1) * 100));
    this.intensity.value = String(Math.round((cue?.intensity?.default ?? 0.7) * 100));
    this.intensityValue.textContent = `${this.intensity.value}%`;
    this.hold.value = '';
    this.holdField.hidden = !cue?.holdTiming;
    this.cueDetail.hidden = !cue;
    this.adjust.hidden = !cue;
    if (cue) {
      const parts = this.bodyParts.filter(part => part.cueIds.includes(cue.id)).map(part => part.label);
      this.cueDetail.textContent = [cue.description, parts.join(', '), `${seconds(cue.durationMs)} s`].filter(Boolean).join(' · ');
    }
  }

  setActor(actor) {
    this.selectedActor = actor || 'steve';
    this.renderCues();
  }

  readCue(move = this.selected) {
    if (!move) return null;
    const adjusted = this.selected?.id === move.id;
    const cue = { ...move, actor: this.selectedActor, intensity: adjusted ? Number(this.intensity.value) / 100 : move.intensity?.default ?? 0.7 };
    if (!adjusted || !cue.holdTiming || this.hold.value === '') return cue;
    const holdMs = Number(this.hold.value);
    if (!Number.isInteger(holdMs) || holdMs < 0 || holdMs > this.catalog.maxHoldMs) {
      this.showError(`Enter a hold between 0 and ${this.catalog.maxHoldMs} ms.`);
      return null;
    }
    return { ...cue, holdMs, durationMs: cue.holdTiming.enterMs + holdMs + cue.holdTiming.exitMs };
  }

  addCue(next = this.readCue(), startMs) {
    if (!next || this.queue.length >= QUEUE_LIMIT) return;
    const previous = this.queue.at(-1);
    const suggested = previous ? previous.startMs + (this.timing.value === 'together' ? 0 : previous.durationMs) : 0;
    this.picked = this.queue.length;
    return this.setQueue([...this.queue, { ...next, requestedStartMs: startMs ?? suggested }]);
  }

  setQueue(cues) {
    try {
      this.queue = scheduleRehearsal(cues);
    } catch (error) {
      this.showError(error.message);
      return false;
    }
    this.showError('');
    this.renderSequence();
    return true;
  }

  moveCue(index, requestedStartMs, focus) {
    if (!Number.isInteger(requestedStartMs) || requestedStartMs < 0 || requestedStartMs > LATEST_START_MS) {
      this.showError(`Choose a start between 0 and ${seconds(LATEST_START_MS)} seconds.`);
      return false;
    }
    const next = this.queue.map((cue, i) => i === index ? { ...cue, requestedStartMs } : cue);
    this.picked = index;
    const updated = this.setQueue(next);
    if (updated && focus) this.focusQueued(index, focus);
    return updated;
  }

  focusQueued(index, selector) {
    const target = selector === '.cue-bar'
      ? this.sequence.querySelector(`.cue-bar[data-index="${index}"]`)
      : this.sequence.querySelector(`.cue-move-detail ${selector}`);
    target?.focus({ preventScroll: true });
  }

  makeDraggable(element, getItem) {
    let origin;
    let moved = false;
    element.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      origin = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
      moved = false;
      delete element.dataset.dragged;
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove', event => {
      if (origin?.pointerId !== event.pointerId) return;
      if (!moved) {
        if (Math.hypot(event.clientX - origin.clientX, event.clientY - origin.clientY) < 6) return;
        moved = true;
        element.dataset.dragged = 'true';
        const item = getItem(origin);
        if (!item) return;
        if (item.move && this.queue.length >= QUEUE_LIMIT) {
          this.showError(`The sequence holds up to ${QUEUE_LIMIT} moves.`);
          return;
        }
        this.drag = item;
        this.dragLabel = this.el('div', 'cue-drag-label', item.move?.label ?? this.queue[item.index].label);
        this.dragLabel.setAttribute('aria-hidden', 'true');
        this.document.body.append(this.dragLabel);
      }
      if (this.drag) this.previewDrop(event);
    });
    element.addEventListener('pointerup', event => {
      if (origin?.pointerId !== event.pointerId) return;
      origin = null;
      if (this.drag && this.overTimeline(event)) this.dropCue(event);
      else this.endDrag();
    });
    element.addEventListener('lostpointercapture', () => {
      if (!origin) return;
      origin = null;
      this.endDrag();
    });
  }

  timeAt(clientX) {
    const bounds = this.axis.getBoundingClientRect();
    return bounds.width ? (clientX - bounds.left) / bounds.width * this.timelineMs : 0;
  }

  dropTime(event) {
    const ms = this.timeAt(event.clientX) - this.drag.offsetMs;
    return Math.max(0, Math.min(LATEST_START_MS, Math.round(ms / DRAG_STEP_MS) * DRAG_STEP_MS));
  }

  previewDrop(event) {
    this.dragLabel.style.left = `${event.clientX}px`;
    this.dragLabel.style.top = `${event.clientY}px`;
    this.timeline.style.setProperty('--cue-drop', `${this.dropTime(event) / this.timelineMs * 100}%`);
    this.timeline.classList.toggle('drop-ready', this.overTimeline(event));
  }

  overTimeline({ clientX, clientY }) {
    const bounds = this.timeline.getBoundingClientRect();
    return clientX >= bounds.left && clientX <= bounds.right && clientY >= bounds.top && clientY <= bounds.bottom;
  }

  dropCue(event) {
    const { index, move } = this.drag;
    const startMs = this.dropTime(event);
    this.endDrag();
    const updated = move ? this.addCue(move, startMs) : this.moveCue(index, startMs, '.cue-bar');
    if (updated) {
      const bar = this.sequence.querySelector('.cue-bar[data-index="' + this.picked + '"]');
      sparkleMotion(bar, 'cue-landing');
    }
  }

  endDrag() {
    this.drag = null;
    this.dragLabel?.remove();
    this.dragLabel = null;
    this.timeline.classList.remove('drop-ready');
  }

  el(tag, className, text) {
    const node = this.document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  button(text, className, action) {
    const button = this.el('button', className, text);
    button.type = 'button';
    button.addEventListener('click', event => {
      if (!button.dataset.dragged || event?.detail === 0) action(event);
    });
    return button;
  }

  renderSequence() {
    this.timelineMs = Math.max(6000, Math.ceil(Math.max(0, ...this.queue.map(cue => cue.startMs + cue.durationMs)) / 1000) * 1000);
    this.timeline.style.setProperty('--cue-seconds', String(seconds(this.timelineMs)));
    const ticks = [];
    for (let i = 0; i <= seconds(this.timelineMs); i++) {
      const tick = this.el('span', 'cue-ruler-tick', `${i}s`);
      tick.style.left = `${i * 100000 / this.timelineMs}%`;
      ticks.push(tick);
    }
    this.axis.replaceChildren(...ticks);
    if (!Number.isInteger(this.picked) || this.picked >= this.queue.length) this.picked = this.queue.length - 1;
    // Every move an actor makes shares one row; moves that overlap in time stack inside it.
    const actors = [...new Set(this.queue.map(cue => cue.actor || 'steve'))];
    const rows = actors.map(actorId => this.renderActorRow(actorId));
    const picked = this.queue[this.picked];
    this.sequence.replaceChildren(...rows, ...(picked ? [this.renderMoveDetail(picked, this.picked)] : []));
    const empty = this.queue.length === 0;
    this.sequence.hidden = this.sequenceActions.hidden = this.timelineHelp.hidden = this.timingField.hidden = this.count.hidden = empty;
    this.timelineEmpty.hidden = !empty;
    this.count.textContent = `${this.queue.length} / ${QUEUE_LIMIT}`;
    this.renderButtons();
  }

  renderActorRow(actorId) {
    const item = this.el('li', 'cue-timeline-row cue-actor-row');
    item.dataset.actor = actorId;
    const moves = this.queue.map((cue, index) => ({ cue, index })).filter(({ cue }) => (cue.actor || 'steve') === actorId)
      .sort((a, b) => a.cue.startMs - b.cue.startMs || a.index - b.index);
    const label = this.el('div', 'cue-timeline-label');
    label.append(this.el('strong', '', actorLabel(actorId)),
      this.el('span', 'subtext', `${moves.length} ${moves.length === 1 ? 'move' : 'moves'}`));
    const track = this.el('div', 'cue-track');
    const stackEnds = [];
    for (const { cue, index } of moves) {
      let level = stackEnds.findIndex(endMs => endMs <= cue.startMs);
      if (level < 0) level = stackEnds.length;
      stackEnds[level] = cue.startMs + cue.durationMs;
      track.append(this.renderBar(cue, index, level));
    }
    track.style.height = `${Math.max(1, stackEnds.length) * STACK_PX + 6}px`;
    item.append(label, track, this.el('div', 'cue-timeline-controls'));
    return item;
  }

  renderBar(cue, index, level) {
    const bar = this.button(cue.label, 'cue-bar', () => {
      this.picked = index;
      this.renderSequence();
      this.focusQueued(index, '.cue-bar');
    });
    bar.dataset.index = String(index);
    bar.dataset.lane = cue.lane;
    bar.classList.toggle('picked', index === this.picked);
    bar.style.left = `${cue.startMs / this.timelineMs * 100}%`;
    bar.style.width = `${cue.durationMs / this.timelineMs * 100}%`;
    bar.style.top = `${3 + level * STACK_PX}px`;
    bar.setAttribute('aria-label', `${cue.label}, plays at ${seconds(cue.startMs)} seconds. Use left or right arrow to move it.`);
    bar.title = `${cue.label} · ${seconds(cue.startMs)}–${seconds(cue.startMs + cue.durationMs)} s${cue.holdMs ? ` · ${seconds(cue.holdMs)} s hold` : ''}`;
    this.makeDraggable(bar, event => ({ index, offsetMs: this.timeAt(event.clientX) - cue.startMs }));
    bar.addEventListener('keydown', event => {
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (!direction) return;
      event.preventDefault();
      const step = event.shiftKey ? 500 : DRAG_STEP_MS;
      this.moveCue(index, Math.max(0, Math.min(LATEST_START_MS, cue.requestedStartMs + direction * step)), '.cue-bar');
    });
    return bar;
  }

  /** The picked move's own settings, under the shared rows. */
  renderMoveDetail(cue, index) {
    const item = this.el('li', 'cue-timeline-row cue-move-detail');
    item.dataset.lane = cue.lane;
    const actorId = cue.actor || 'steve';
    item.dataset.actor = actorId;
    const label = this.el('div', 'cue-timeline-label');
    const titleRow = this.el('div', 'cue-label-head');
    const actorBtn = this.button(actorLabel(actorId), 'cue-actor-badge', () => {
      const nextActor = ACTOR_CYCLE[(ACTOR_CYCLE.indexOf(actorId) + 1) % ACTOR_CYCLE.length];
      this.setQueue(this.queue.map((item, i) => (i === index ? { ...item, actor: nextActor } : item)));
    });
    actorBtn.title = 'Click to switch actor';
    titleRow.append(this.el('strong', '', cue.label), actorBtn);
    label.append(titleRow);
    const info = this.el('div', 'cue-move-info subtext', [
      `${Math.round(cue.intensity * 100)}%`, cue.holdMs === undefined ? null : `${seconds(cue.holdMs)} s hold`,
      `${seconds(cue.durationMs)} s long`, cue.startMs > cue.requestedStartMs ? `plays at ${seconds(cue.startMs)} s (a body part was busy)` : null,
    ].filter(Boolean).join(' · '));
    const controls = this.el('div', 'cue-timeline-controls');
    const input = this.el('input', 'cue-start-input');
    input.type = 'number';
    input.min = '0';
    input.max = String(seconds(LATEST_START_MS));
    input.step = 'any';
    input.value = String(seconds(cue.requestedStartMs));
    input.setAttribute('aria-label', `Requested start for ${cue.label} in seconds`);
    input.addEventListener('change', () => {
      const ms = Math.round(input.valueAsNumber * 1000);
      const focus = this.document.activeElement === input ? '.cue-start-input' : null;
      if (!this.moveCue(index, ms, focus)) input.value = String(seconds(cue.requestedStartMs));
    });
    const time = this.el('label', 'cue-start-label');
    time.append(input, this.el('span', 'subtext', 's'));
    const remove = this.button('×', 'btn quiet sm cue-remove', () => {
      this.picked = Math.max(0, index - 1);
      this.setQueue(this.queue.filter((_, i) => i !== index));
      if (this.queue.length) this.focusQueued(this.picked, '.cue-bar');
      else this.addButton.focus({ preventScroll: true });
    });
    remove.setAttribute('aria-label', `Remove ${cue.label} from the sequence`);
    controls.append(time, remove);
    item.append(label, info, controls);
    return item;
  }

  play(cues) {
    if (!this.state.stageReady || !cues.length) return;
    this.showError('');
    this.send({ type: 'performance_play', cues: cues.map(({ id, actor, intensity, startMs, requestedStartMs, holdMs }) => ({
      id, ...(actor && actor !== 'steve' ? { actor } : {}), intensity, startMs: requestedStartMs ?? startMs, holdMs,
    })) });
  }

  renderButtons() {
    for (const button of this.cueList.querySelectorAll('[data-cue]')) {
      const selected = button.dataset.cue === this.selected?.id;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('active', selected);
    }
    const who = actorLabel(this.selectedActor);
    this.testButton.textContent = `Try (${who})`;
    this.addButton.textContent = `Add (${who})`;
    this.testButton.disabled = !this.selected || !this.state.stageReady;
    this.addButton.disabled = !this.selected || this.queue.length >= QUEUE_LIMIT;
    this.playButton.disabled = !this.queue.length || !this.state.stageReady;
    this.stopButton.disabled = this.stopRehearsal.disabled = !this.state.activeId;
    this.stopRehearsal.hidden = !this.state.activeId;
  }

  showError(message) {
    this.error.hidden = !message;
    this.error.textContent = message;
  }

  setState(state) {
    this.state = state;
    const active = state.receipts.find(receipt => receipt.id === state.activeId);
    const playing = active?.cues.filter(cue => cue.status === 'playing').map(cue => cue.label).join(', ');
    this.status.textContent = playing ? `Playing ${playing}` : active ? 'Waiting for stage…' : state.stageReady ? 'Stage ready' : 'Stage closed';
    this.status.dataset.ready = String(state.stageReady);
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
