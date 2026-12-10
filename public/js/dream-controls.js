import { burstFrom } from './sparkle.js';

const dateLabel = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const shortDate = value => new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' });
const label = id => String(id).replace(/_/g, ' ');
const SHOW_STEPS = { scripting: 'Writing the script…', anchors: 'Painting new world art…', producing: 'Painting the pictures and recording his voice…', voicing: 'Recording his voice…' };
const SHOW_STATUS = {
  scripting: 'Writing the script…', producing: 'Painting the pictures and recording his voice…', voicing: 'Recording his voice…', ready: 'Ready to play',
  needs_voice: 'Needs narration', failed: 'Couldn’t make this show',
};
const isPainting = scene => scene.painting || scene.detailShot?.painting;
const showBadge = { scripting: 'Writing', producing: 'Painting', voicing: 'Recording', ready: 'Ready', needs_voice: 'Needs voice', failed: 'Needs attention' };

function pendingPictures(show) {
  return show.scenes.some(scene => scene.imageStatus !== 'ready' || (scene.detailShot && scene.detailShot.imageStatus !== 'ready'));
}

// Steve's dreams, read-only, each with the shows he performs from it. Dreams come one per consolidation run
// (older ones came from single saved conversations); every consolidation dream gets a show made automatically.
export class DreamControls {
  constructor(document, { onSelectDream } = {}) {
    this.document = document;
    this.onSelectDream = onSelectDream || null;
    const get = id => document.getElementById(`dream-${id}`);
    this.panel = document.getElementById('dreams-panel');
    this.status = get('status');
    this.archive = get('archive');
    this.empty = get('empty');
    this.selected = get('selected');
    this.title = get('selected-title');
    this.date = get('date');
    this.storyDisclosure = get('story-disclosure');
    this.provenance = get('provenance');
    this.story = get('story');
    this.motifs = get('motifs');
    this.make = get('make');
    this.stop = get('stop');
    this.theater = get('theater');
    this.showStatus = get('show-status');
    this.versionPicker = get('version-picker');
    this.version = get('version');
    this.showActions = get('show-actions');
    this.showError = get('show-error');
    this.scenes = get('scenes');
    this.showOptions = get('show-options');
    this.palette = get('palette');
    this.showSecondary = get('show-secondary');
    this.showByDream = new Map();
    this.dreamRows = new Map();
    this.sceneRows = new Map();
    this.request = 0;
    this.busy = new Set();
    this.readyShows = null;
    this.make.addEventListener('click', () => {
      const dreamId = this.dreamId;
      if (dreamId) this.act(`make-${dreamId}`, `/api/dreams/${dreamId}/show`, 'POST',
        ({ showId }) => { if (showId) this.showByDream.set(dreamId, showId); });
    });
    this.stop.addEventListener('click', () => this.act('stop', '/api/dreams/shows/stop'));
    this.version.addEventListener('change', () => {
      this.showByDream.set(this.dreamId, Number(this.version.value));
      this.render();
    });
  }

  async load() {
    clearTimeout(this.pollTimer);
    const request = ++this.request;
    try {
      const response = await fetch('/api/dreams');
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Dreams are unavailable.');
      if (request !== this.request) return;
      this.state = data;
      this.render();
      const working = data.dreaming.length || data.consolidating || data.making || data.queued?.length || data.playing || data.painting?.length;
      if (working && this.panel && !this.panel.hidden) this.pollTimer = setTimeout(() => this.load(), data.playing ? 1500 : 3000);
    } catch (error) {
      if (request === this.request) this.status.textContent = error.message;
    }
  }

  async act(key, url, method = 'POST', onSuccess) {
    if (this.busy.has(key)) return;
    this.busy.add(key);
    try {
      const response = await fetch(url, { method });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'That didn’t work.');
      onSuccess?.(data);
    } catch (error) {
      this.status.textContent = error.message;
      this.busy.delete(key);
      return;
    }
    this.busy.delete(key);
    await this.load();
  }

  statusText() {
    const { dreams, shows = [], dreaming, failures, available, consolidating, making, playing, showFailures = [] } = this.state;
    if (playing) {
      const live = shows.find(show => show.id === playing.showId);
      const title = dreams.find(dream => dream.id === live?.dreamId)?.title;
      return `On stage · ${title || 'Dream show'} · Scene ${playing.scene} of ${playing.of}`;
    }
    if (consolidating) return 'Steve is dreaming…';
    if (making?.step === 'anchors' && making.anchors?.total) {
      return `Steve is making a show · Painting new world art ${making.anchors.done}/${making.anchors.total}…`;
    }
    if (making) return `Steve is making a show · ${SHOW_STEPS[making.step] ?? '…'}`;
    if (dreaming.length) {
      return `Steve is dreaming about saved conversation ${dreaming.map(id => '#' + id).join(', ')}…`;
    }
    if (failures.length) {
      return failures.map(item => `Couldn’t write a dream for conversation #${item.exchangeId}: ${item.error}`).join(' ');
    }
    if (showFailures.length) return showFailures.map(item => `Couldn’t make a show: ${item.error}`).join(' ');
    if (!available) return 'Configure Steve’s GPT connection so he can dream.';
    return dreams.length ? '' : 'Steve dreams each time consolidation runs, from Memory & Identity.';
  }

  el(tag, className, text) {
    const node = this.document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  button(text, onClick, className = 'btn sm') {
    const node = this.el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  /** Chooses a dream from elsewhere (a moon's card), as if it were clicked in the list, and brings it into view. */
  showDream(id) {
    // Before the Dreams tab has loaded, the choice waits and is picked up by its first render.
    this.dreamId = id;
    const dream = this.state?.dreams?.find(item => item.id === id);
    if (!dream) return false;
    this.render();
    this.onSelectDream?.(dream);
    this.selected?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    return true;
  }

  render() {
    const { dreams, shows = [], playing } = this.state;
    const status = this.statusText();
    if (this.status.textContent !== status) this.status.textContent = status;
    this.stop.hidden = !playing;
    const nowReady = new Set(shows.filter(show => show.status === 'ready').map(show => show.id));
    const previousReady = this.readyShows;
    this.readyShows = nowReady;
    const dream = dreams.find(item => item.id === this.dreamId) ?? dreams[0];
    this.dreamId = dream?.id;
    this.empty.hidden = Boolean(dream);
    this.selected.hidden = this.theater.hidden = !dream;
    this.renderArchive(dreams, shows, playing);
    if (!dream) {
      this.resetShow(null);
      return;
    }

    const versions = shows.filter(show => show.dreamId === dream.id);
    const show = versions.find(item => item.id === this.showByDream.get(dream.id)) ?? versions[0];
    if (show) this.showByDream.set(dream.id, show.id);
    this.renderDream(dream, show);
    this.renderVersions(versions, show);
    this.renderShow(show, playing, show && previousReady && !previousReady.has(show.id) && nowReady.has(show.id));
  }

  renderArchive(dreams, shows, playing) {
    const layout = dreams.map(dream => dream.id).join();
    if (layout !== this.archiveLayout) {
      const old = this.dreamRows;
      this.dreamRows = new Map(dreams.map(dream => {
        if (old.has(dream.id)) return [dream.id, old.get(dream.id)];
        const button = this.button('', () => {
          this.dreamId = dream.id;
          this.render();
          this.onSelectDream?.(dream);
        }, 'dream-choice');
        button.dataset.dreamId = String(dream.id);
        button.setAttribute('aria-controls', 'dream-selected dream-theater');
        const badge = this.el('span', 'dream-choice-badge');
        const meta = this.el('span', 'dream-choice-meta');
        const date = this.el('time', 'subtext', shortDate(dream.createdAt));
        date.dateTime = dream.createdAt;
        meta.append(date, badge);
        button.append(this.el('strong', '', dream.title || 'Untitled dream'), meta);
        return [dream.id, { button, badge }];
      }));
      const focused = this.document.activeElement?.dataset?.dreamId;
      this.archive.replaceChildren(...[...this.dreamRows.values()].map(({ button }) => button));
      if (focused) this.dreamRows.get(Number(focused))?.button.focus({ preventScroll: true });
      this.archiveLayout = layout;
    }
    const liveDream = shows.find(show => show.id === playing?.showId)?.dreamId;
    for (const [id, { button, badge }] of this.dreamRows) {
      button.setAttribute('aria-pressed', String(id === this.dreamId));
      const latest = shows.find(show => show.dreamId === id);
      const status = liveDream === id ? 'live' : this.state.queued?.includes(id) ? 'queued'
        : latest?.scenes.some(isPainting) ? 'producing' : latest?.status;
      badge.dataset.status = status || '';
      badge.textContent = status === 'live' ? 'On stage' : status === 'queued' ? 'Queued' : showBadge[status] || 'No show yet';
    }
  }

  renderDream(dream, show) {
    if (this.displayedDreamId !== dream.id) {
      this.title.textContent = dream.title || 'Untitled dream';
      this.date.textContent = dateLabel(dream.createdAt);
      this.storyDisclosure.open = false;
      const from = dream.runId ? `Consolidation run #${dream.runId}`
        : dream.memoryIds ? `Dreamed from ${dream.memoryIds.length} memories`
          : dream.sourceExchangeId ? `From conversation #${dream.sourceExchangeId}` : null;
      this.provenance.textContent = [from, dream.turnCount ? `${dream.turnCount} messages` : null, dream.model].filter(Boolean).join(' · ');
      this.story.textContent = dream.dream;
      this.motifs.textContent = dream.motifs.join(' · ');
      this.motifs.hidden = !dream.motifs.length;
      this.displayedDreamId = dream.id;
    }
    this.make.textContent = show ? 'Make another show' : 'Make a show';
    this.make.className = show ? 'btn sm quiet' : 'btn sm sticker-action';
    this.make.hidden = !this.state.available || Boolean(this.state.making) || Boolean(this.state.queued?.length);
  }

  renderVersions(versions, show) {
    this.versionPicker.hidden = versions.length < 2;
    const key = versions.map(item => item.id).join();
    if (key !== this.versionKey) {
      this.version.replaceChildren(...versions.map((item, index) => {
        const option = this.el('option', '', `Show ${versions.length - index} · ${dateLabel(item.createdAt)}`);
        option.value = String(item.id);
        return option;
      }));
      this.versionKey = key;
    }
    if (show && this.version.value !== String(show.id)) this.version.value = String(show.id);
  }

  resetShow(id) {
    if (this.displayedShowId === id) return;
    for (const view of this.sceneRows.values()) view.audio.pause?.();
    this.sceneRows.clear();
    this.scenes.replaceChildren();
    this.showOptions.open = false;
    this.displayedShowId = id;
  }

  renderShow(show, playing, fresh) {
    this.resetShow(show?.id ?? null);
    if (!show) {
      delete this.theater.dataset.status;
      this.theater.dataset.live = 'false';
      this.showStatus.textContent = this.state.queued?.includes(this.dreamId) ? 'Queued for a show.' : 'No show for this dream yet.';
      this.showError.hidden = true;
      this.showOptions.hidden = true;
      this.showActions.replaceChildren();
      this.actionsKey = null;
      return;
    }
    const live = playing?.showId === show.id;
    const painting = show.scenes.some(isPainting);
    const unpainted = pendingPictures(show);
    const voiceReady = this.state.voiceReady === true;
    this.theater.dataset.status = show.status;
    this.theater.dataset.live = String(live);
    const status = live ? `Playing scene ${playing.scene} of ${playing.of}`
      : painting ? 'Painting the storyboard…' : SHOW_STATUS[show.status] ?? show.status;
    if (this.showStatus.textContent !== status) this.showStatus.textContent = status;
    this.showError.textContent = show.error || '';
    this.showError.hidden = !show.error;
    this.palette.textContent = show.palette ? `Palette · ${show.palette}` : '';
    this.palette.hidden = !show.palette;
    const key = [show.id, show.status, live, painting, unpainted, voiceReady, show.palette].join();
    if (key !== this.actionsKey) {
      this.renderShowActions(show, { live, painting, unpainted, voiceReady });
      this.actionsKey = key;
    }
    for (const scene of show.scenes) this.updateScene(show, scene, live, playing?.scene === scene.n);
    if (fresh) setTimeout(() => burstFrom(this.theater, { count: 26 }), 0);
  }

  renderShowActions(show, { live, painting, unpainted, voiceReady }) {
    const actions = [];
    const secondary = [];
    const url = `/api/dreams/shows/${show.id}`;
    if (!live && show.status === 'ready') {
      actions.push(this.button('▶ Play on stage', () => this.act(`play-${show.id}`, `${url}/play`), 'btn sm primary'));
    }
    if (!live && ['needs_voice', 'ready'].includes(show.status)) {
      const hasNarration = show.status === 'ready';
      const group = hasNarration ? secondary : actions;
      const record = this.button(hasNarration ? 'Re-record voice' : 'Record voice',
        () => this.act(`voice-${show.id}`, `${url}/voice`), hasNarration ? 'btn sm quiet' : 'btn sm primary');
      record.disabled = !voiceReady;
      group.push(record);
      if (!voiceReady) group.push(this.el('span', 'subtext', 'Steve’s local voice engine is unavailable.'));
    }
    const editable = ['needs_voice', 'ready', 'failed'].includes(show.status);
    if (!live && unpainted && !painting && editable) {
      actions.push(this.button('Paint missing shots', () => this.act(`paint-${show.id}`, `${url}/pictures`), 'btn sm quiet'));
    }
    if (!live && editable && !painting) {
      secondary.push(this.button('Delete show', () => {
        if (globalThis.confirm?.('Delete this show and its recorded voice? The dream stays.') === false) return;
        this.act(`delete-${show.id}`, url, 'DELETE');
      }, 'btn sm quiet'));
    }
    this.showActions.replaceChildren(...actions);
    this.showSecondary.replaceChildren(...secondary);
    this.showOptions.hidden = !show.palette && !secondary.length;
  }

  mountScene(showId, n) {
    const item = this.el('li', 'dream-scene');
    const top = this.el('header', 'dream-scene-top');
    const feeling = this.el('span', 'pill');
    const duration = this.el('span', 'subtext dream-scene-duration');
    top.append(this.el('h3', '', `Scene ${n}`), feeling, duration);
    const pictures = this.el('div', 'dream-pictures');
    const details = this.el('details', 'dream-scene-details');
    const lines = this.el('p', 'dream-scene-lines');
    const image = this.el('p', 'subtext dream-scene-image');
    const gestures = this.el('div', 'dream-scene-gestures');
    const audio = this.el('audio', 'dream-scene-audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.setAttribute('aria-label', `Preview voice for scene ${n}`);
    const redo = this.button('Redo actions', () => this.act(`actions-${showId}-${n}`, `/api/dreams/shows/${showId}/scenes/${n}/actions`), 'btn sm quiet dream-redo');
    details.append(this.el('summary', '', 'Scene details'), lines, audio, gestures, image, redo);
    item.append(top, pictures, details);
    this.scenes.append(item);
    return { item, feeling, duration, pictures, lines, image, gestures, audio, redo };
  }

  updateScene(show, scene, live, playing) {
    if (!this.sceneRows.has(scene.n)) this.sceneRows.set(scene.n, this.mountScene(show.id, scene.n));
    const view = this.sceneRows.get(scene.n);
    view.item.classList.toggle('playing', live && playing);
    view.item.dataset.painting = String(Boolean(isPainting(scene)));
    view.feeling.dataset.feeling = scene.reaction;
    view.feeling.textContent = `${label(scene.reaction)} ${'•'.repeat(scene.intensity)}`;
    view.duration.textContent = scene.voiceMs ? `${(scene.voiceMs / 1000).toFixed(1)} s` : '';
    view.redo.hidden = live;
    view.lines.textContent = scene.lines;
    view.image.textContent = scene.image;
    view.audio.hidden = !scene.hasVoice;
    if (scene.hasVoice && view.voiceMs !== scene.voiceMs) {
      view.audio.src = `/api/dreams/shows/${show.id}/scene-${scene.n}.wav?v=${scene.voiceMs}`;
      view.voiceMs = scene.voiceMs;
    }
    const picturesKey = JSON.stringify([scene.image, scene.imageStatus, scene.paintedAt, scene.imageError, scene.painting, scene.reaction, scene.detailShot]);
    if (view.picturesKey !== picturesKey) {
      const pictures = [this.renderPicture(show, scene)];
      if (scene.detailShot) pictures.push(this.renderPicture(show, scene, 'detail'));
      view.pictures.replaceChildren(...pictures);
      view.picturesKey = picturesKey;
    }
    const gesturesKey = JSON.stringify([scene.cues, scene.rejectedCues]);
    if (view.gesturesKey !== gesturesKey) {
      view.gestures.replaceChildren(this.renderActions(scene));
      view.gesturesKey = gesturesKey;
    }
  }

  /** Each shot has its own saved picture and repaint control. */
  renderPicture(show, scene, shot = 'wide') {
    const closeUp = shot === 'detail';
    const picture = closeUp ? scene.detailShot : scene;
    const title = closeUp ? 'Close-up' : scene.detailShot ? 'Wide shot' : 'Picture';
    const card = this.el('div', 'dream-shot');
    const frame = this.el('div', `dream-picture is-${picture.painting ? 'painting' : picture.imageStatus || 'pending'}`);
    frame.dataset.feeling = scene.reaction;
    if (picture.imageStatus === 'ready') {
      const link = this.el('a', 'dream-picture-link');
      link.href = `/api/dreams/shows/${show.id}/scene-${scene.n}${closeUp ? '-detail' : ''}.png?v=${encodeURIComponent(picture.paintedAt ?? '')}`;
      link.target = '_blank';
      link.rel = 'noopener';
      link.setAttribute('aria-label', `Open ${title.toLowerCase()} for scene ${scene.n}`);
      const img = this.el('img');
      img.alt = picture.image || scene.image;
      img.loading = 'lazy';
      img.src = link.href;
      link.append(img);
      frame.append(link);
    } else {
      const note = picture.painting ? 'Painting…' : picture.imageStatus === 'fallback' ? 'The image model declined this one'
        : picture.imageStatus === 'failed' ? (picture.imageError || 'Couldn’t paint this one') : 'No picture yet';
      frame.append(this.el('span', 'dream-picture-note', note));
    }
    const actions = this.el('div', 'dream-shot-actions');
    actions.append(this.el('span', 'subtext', title));
    if (picture.imageStatus && picture.imageStatus !== 'pending') {
      const redo = this.button(picture.imageStatus === 'ready' ? 'Redo' : 'Retry',
        () => this.act(`image-${show.id}-${scene.n}-${shot}`, `/api/dreams/shows/${show.id}/scenes/${scene.n}/image${closeUp ? '/detail' : ''}`), 'btn sm quiet dream-shot-redo');
      redo.setAttribute('aria-label', `Repaint ${title.toLowerCase()} for scene ${scene.n}`);
      actions.append(redo);
    }
    card.append(frame, actions);
    if (picture.imageStatus === 'ready' && picture.imageError && !picture.painting) {
      card.append(this.el('p', 'subtext dream-shot-error', picture.imageError));
    }
    return card;
  }

  /** His gestures, grouped by the sentence they land on. Rejected ones are struck through. */
  renderActions(scene) {
    const wrap = this.el('div', 'dream-actions');
    const bySentence = new Map();
    for (const cue of scene.cues) {
      if (!bySentence.has(cue.sentence)) bySentence.set(cue.sentence, []);
      bySentence.get(cue.sentence).push(cue);
    }
    for (const [sentence, cues] of [...bySentence].sort((a, b) => a[0] - b[0])) {
      const row = this.el('div', 'dream-action-row');
      row.append(this.el('span', 'dream-action-sentence', String(sentence)));
      for (const cue of cues) row.append(this.el('span', 'tag dream-action', `${cue.timing === 'together' ? '+ ' : ''}${label(cue.id)}`));
      wrap.append(row);
    }
    if (!scene.cues.length) wrap.append(this.el('span', 'subtext', 'No actions'));
    for (const reason of scene.rejectedCues ?? []) wrap.append(this.el('span', 'tag dream-action rejected', reason));
    return wrap;
  }
}
