import { burstFrom } from './sparkle.js';

const dateLabel = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const label = id => String(id).replace(/_/g, ' ');
const SHOW_STEPS = { scripting: 'Writing the script…', producing: 'Painting the pictures and recording his voice…', voicing: 'Recording his voice…' };
const SHOW_STATUS = {
  scripting: 'Writing the script…', producing: 'Painting the pictures and recording his voice…', voicing: 'Recording his voice…', ready: 'Ready to play',
  needs_voice: 'Needs his voice: turn on Steve’s voice engine, then record it.', failed: 'Couldn’t make this show',
};

// Steve's dreams, read-only, each with the shows he performs from it. Dreams come one per consolidation run
// (older ones came from single saved conversations); every consolidation dream gets a show made automatically.
export class DreamControls {
  constructor(document) {
    this.document = document;
    this.panel = document.getElementById('dreams-panel');
    this.status = document.getElementById('dream-status');
    this.archive = document.getElementById('dream-archive');
    this.openIds = new Set();
    this.busy = new Set();
    this.readyShows = null;
  }

  async load() {
    clearTimeout(this.pollTimer);
    try {
      const response = await fetch('/api/dreams');
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Dreams are unavailable.');
      this.state = data;
      this.render();
      const working = data.dreaming.length || data.consolidating || data.making || data.queued?.length || data.playing || data.painting?.length;
      if (working && this.panel && !this.panel.hidden) this.pollTimer = setTimeout(() => this.load(), data.playing ? 1500 : 3000);
    } catch (error) {
      this.status.textContent = error.message;
    }
  }

  async act(key, url, method = 'POST') {
    if (this.busy.has(key)) return;
    this.busy.add(key);
    try {
      const response = await fetch(url, { method });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'That didn’t work.');
    } catch (error) {
      this.status.textContent = error.message;
      this.busy.delete(key);
      return;
    }
    this.busy.delete(key);
    await this.load();
  }

  statusText() {
    const { dreams, dreaming, failures, available, consolidating, making, playing, showFailures = [] } = this.state;
    if (playing) return `Steve is performing a dream · scene ${playing.scene} of ${playing.of}`;
    if (consolidating) return 'Steve is dreaming…';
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

  render() {
    const { dreams, shows = [], playing } = this.state;
    this.status.textContent = this.statusText();
    for (const record of this.archive.querySelectorAll('details[open]')) this.openIds.add(record.dataset.id);
    const nowReady = new Set(shows.filter(show => show.status === 'ready').map(show => show.id));
    const fresh = this.readyShows ? [...nowReady].filter(id => !this.readyShows.has(id)) : [];
    this.readyShows = nowReady;
    this.archive.innerHTML = '';
    if (!dreams.length) this.archive.append(this.el('p', 'subtext cute-empty', 'No dreams yet. Sweet ones are coming.'));
    dreams.forEach((item, index) => {
      const record = this.el('details', 'dream-record');
      record.dataset.id = String(item.id);
      record.open = this.openIds.has(record.dataset.id) || (index === 0 && !this.openIds.size);
      record.addEventListener('toggle', () => {
        if (record.open) this.openIds.add(record.dataset.id);
        else this.openIds.delete(record.dataset.id);
      });
      const provenance = this.el('p', 'subtext', [dateLabel(item.createdAt), item.runId ? `Consolidation run #${item.runId}` : `From conversation #${item.sourceExchangeId}`,
        `${item.turnCount} messages`, item.model].filter(Boolean).join(' · '));
      record.append(this.el('summary', '', item.title || 'Untitled dream'), provenance, this.el('div', 'dream-story', item.dream));
      if (item.motifs.length) record.append(this.el('p', 'subtext', item.motifs.join(' · ')));

      const mine = shows.filter(show => show.dreamId === item.id);
      const making = this.state.making?.dreamId === item.id || this.state.queued?.includes(item.id);
      const bar = this.el('div', 'dream-show-bar');
      if (!making && this.state.available) bar.append(this.button(mine.length ? 'Make another show' : 'Make a show',
        () => this.act(`make-${item.id}`, `/api/dreams/${item.id}/show`), 'btn sm sticker-action'));
      if (bar.childNodes?.length !== 0) record.append(bar);
      for (const show of mine) record.append(this.renderShow(show, playing, fresh.includes(show.id)));
      this.archive.append(record);
    });
  }

  renderShow(show, playing, fresh) {
    const box = this.el('section', `dream-show status-${show.status}`);
    const live = playing?.showId === show.id;
    const head = this.el('div', 'dream-show-head');
    head.append(this.el('strong', '', '🎬 Dream show'), this.el('span', 'subtext',
      live ? `Playing scene ${playing.scene} of ${playing.of}` : [SHOW_STATUS[show.status] ?? show.status, dateLabel(show.createdAt),
        show.trigger === 'consolidation' ? 'made after consolidation' : null].filter(Boolean).join(' · ')));
    const actions = this.el('div', 'dream-show-actions');
    if (live) actions.append(this.button('Stop', () => this.act('stop', '/api/dreams/shows/stop'), 'btn sm pink'));
    else if (show.status === 'ready') actions.append(this.button('▶ Play on stage', () => this.act(`play-${show.id}`, `/api/dreams/shows/${show.id}/play`), 'btn sm primary'));
    const unpainted = show.scenes.some(scene => scene.imageStatus !== 'ready') && !show.scenes.some(scene => scene.painting);
    if (unpainted && ['needs_voice', 'ready', 'failed'].includes(show.status) && show.scenes.length) {
      actions.append(this.button('🎨 Paint pictures', () => this.act(`paint-${show.id}`, `/api/dreams/shows/${show.id}/pictures`), 'btn sm sticker-action'));
    }
    if (['needs_voice', 'ready'].includes(show.status) && !live) {
      actions.append(this.button(show.status === 'ready' ? 'Re-record voice' : 'Record voice',
        () => this.act(`voice-${show.id}`, `/api/dreams/shows/${show.id}/voice`), 'btn sm quiet'));
    }
    if (!['scripting', 'producing', 'voicing'].includes(show.status) && !show.scenes.some(scene => scene.painting)) {
      actions.append(this.button('Delete show', () => {
        if (globalThis.confirm?.('Delete this show and its recorded voice? The dream stays.') === false) return;
        this.act(`delete-${show.id}`, `/api/dreams/shows/${show.id}`, 'DELETE');
      }, 'btn sm quiet'));
    }
    head.append(actions);
    box.append(head);
    if (show.error) box.append(this.el('p', 'subtext dream-show-error', show.error));
    if (show.palette) box.append(this.el('p', 'subtext', `Palette: ${show.palette}`));

    const scenes = this.el('ol', 'dream-scenes');
    for (const scene of show.scenes) {
      const item = this.el('li', `dream-scene${live && playing.scene === scene.n ? ' playing' : ''}`);
      const top = this.el('div', 'dream-scene-top');
      const feeling = this.el('span', 'pill', `${label(scene.reaction)} ${'•'.repeat(scene.intensity)}`);
      feeling.dataset.feeling = scene.reaction;
      top.append(this.el('span', 'dream-scene-number', String(scene.n)), feeling);
      if (scene.voiceMs) top.append(this.el('span', 'subtext', `${(scene.voiceMs / 1000).toFixed(1)} s`));
      if (!live) top.append(this.button('Redo actions', () => this.act(`actions-${show.id}-${scene.n}`, `/api/dreams/shows/${show.id}/scenes/${scene.n}/actions`), 'btn sm quiet dream-redo'));
      item.append(this.renderPicture(show, scene, live));
      item.append(top, this.el('p', 'dream-scene-lines', scene.lines), this.el('p', 'subtext dream-scene-image', `🖼 ${scene.image}`));
      item.append(this.renderActions(scene));
      if (scene.hasVoice) {
        const audio = this.el('audio', 'dream-scene-audio');
        audio.controls = true;
        audio.preload = 'none';
        audio.src = `/api/dreams/shows/${show.id}/scene-${scene.n}.wav`;
        item.append(audio);
      }
      scenes.append(item);
    }
    box.append(scenes);
    if (fresh) setTimeout(() => burstFrom(box, { count: 26 }), 0);
    return box;
  }

  /** The scene's picture, or what is happening to it. */
  renderPicture(show, scene, live) {
    const frame = this.el('div', `dream-picture is-${scene.painting ? 'painting' : scene.imageStatus || 'pending'}`);
    frame.dataset.feeling = scene.reaction;
    if (scene.imageStatus === 'ready' && !scene.painting) {
      const img = this.el('img');
      img.alt = scene.image;
      img.loading = 'lazy';
      img.src = `/api/dreams/shows/${show.id}/scene-${scene.n}.png?v=${encodeURIComponent(scene.paintedAt ?? '')}`;
      img.addEventListener('click', () => globalThis.open?.(img.src, '_blank'));
      frame.append(img);
    } else {
      const note = scene.painting ? 'Painting…' : scene.imageStatus === 'fallback' ? 'The image model declined this one'
        : scene.imageStatus === 'failed' ? (scene.imageError || 'Couldn’t paint this one') : 'No picture yet';
      frame.append(this.el('span', 'dream-picture-note', note));
    }
    if (!scene.painting && !live && scene.imageStatus && scene.imageStatus !== 'pending') {
      frame.append(this.button(scene.imageStatus === 'ready' ? 'Redo picture' : 'Try again',
        () => this.act(`image-${show.id}-${scene.n}`, `/api/dreams/shows/${show.id}/scenes/${scene.n}/image`), 'btn sm dream-picture-redo'));
    }
    return frame;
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
