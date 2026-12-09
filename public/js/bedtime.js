// Bedtime (Brad, 2026-12-09): every five reviewed conversations Steve gets sleepy. Chat locks until someone tucks him in,
// then the consolidation run plays out as an event: a night sky with each step lighting up, and a good-morning card with
// what he dreamed and learned when he wakes. The stage stages the same night (stage-bedtime.js).
import { fireworks } from './sparkle.js';

/** The run's steps as the ritual names them, in the order they happen. */
export const BEDTIME_STEPS = [
  { id: 'self', glyph: '🧠', label: 'Sorting what he learned', asleep: 'Sorting through what he learned' },
  { id: 'links', glyph: '🔗', label: 'Connecting the dots', asleep: 'Connecting the dots' },
  { id: 'dream', glyph: '🌙', label: 'Dreaming', asleep: 'Dreaming' },
  { id: 'imagination', glyph: '✨', label: 'His world grows', asleep: 'Growing his world' },
  { id: 'identity', glyph: '🪞', label: 'Who he’s becoming', asleep: 'Thinking about who he’s becoming' },
];

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** What one finished step did, in a few words, or null when it has nothing to say. */
export function stepOutcome(id, result) {
  if (!result) return null;
  if (result.error) return { text: 'Didn’t finish', failed: true };
  if (result.skipped) return { text: 'Nothing new', skipped: true };
  if (id === 'self') return { text: result.proposals ? `${plural(result.proposals, 'memory', 'memories')} about himself to review` : 'Nothing new about himself' };
  if (id === 'links') return { text: [result.added ? plural(result.added, 'new link') : 'No new links', result.merges ? plural(result.merges, 'merge') : null].filter(Boolean).join(' · ') };
  if (id === 'dream') return { text: result.title ? `“${result.title}”` : 'Dreamed' };
  if (id === 'imagination') return { text: result.applied ? `${plural(result.applied, 'piece')} added or grown` : 'His world held still' };
  if (id === 'identity') return { text: result.unchanged ? 'Still himself' : result.proposalId ? 'New notes to review' : 'Done' };
  return null;
}

/** The good-morning card's highlights from a finished run. */
export function wakeSummary(run) {
  const steps = run?.steps || {};
  const chips = [];
  if (run?.exchanges) chips.push({ glyph: '💬', text: `Slept on ${plural(run.exchanges, 'conversation')}` });
  if (steps.links?.added) chips.push({ glyph: '🔗', text: plural(steps.links.added, 'new link') });
  if (steps.links?.merges) chips.push({ glyph: '🫧', text: plural(steps.links.merges, 'merge') + ' to review' });
  if (steps.imagination?.applied) chips.push({ glyph: '✨', text: `${plural(steps.imagination.applied, 'world piece')} grew` });
  if (steps.self?.proposals) chips.push({ glyph: '🧠', text: `${plural(steps.self.proposals, 'self-memory', 'self-memories')} to review` });
  if (steps.identity?.proposalId) chips.push({ glyph: '🪞', text: 'New identity notes to review' });
  const missed = BEDTIME_STEPS.filter(step => steps[step.id]?.error).map(step => step.label);
  return {
    dream: steps.dream?.id ? { id: steps.dream.id, title: steps.dream.title } : null,
    chips, missed, failed: run?.status === 'failed',
  };
}

export class Bedtime {
  constructor(document, { onLockChange } = {}) {
    this.document = document;
    this.onLockChange = onLockChange;
    const get = id => document.getElementById(`bedtime-${id}`);
    this.get = get;
    this.lock = get('lock');
    this.overlay = get('overlay');
    this.state = null;
    this.wasRunning = false;
    get('tuck').addEventListener('click', () => this.tuckIn());
    get('minimize').addEventListener('click', () => this.setMini(true));
    get('pill').addEventListener('click', () => this.setMini(false));
    get('done').addEventListener('click', () => this.close());
    get('watch').addEventListener('click', () => this.watch());
  }

  /** Chat waits while he's due for bed or asleep. */
  get locked() {
    return Boolean(this.state?.due || this.state?.running);
  }

  el(tag, text, className) {
    const node = this.document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  render(bedtime) {
    if (!bedtime) return;
    const before = this.locked;
    this.state = bedtime;
    const get = this.get;
    this.lock.hidden = !bedtime.due || bedtime.running;
    get('ready').textContent = `${plural(bedtime.ready, 'conversation')} since his last dream`;
    if (bedtime.running) {
      if (!this.wasRunning) this.fallAsleep();
      this.renderSteps(bedtime.step, null);
    } else if (this.wasRunning) {
      this.wake(bedtime.lastRun);
    }
    this.wasRunning = bedtime.running;
    if (before !== this.locked) this.onLockChange?.(this.locked);
  }

  async tuckIn() {
    const button = this.get('tuck');
    if (button.disabled) return;
    button.disabled = true;
    this.get('lock-status').textContent = '';
    try {
      const response = await fetch('/api/bedtime', { method: 'POST' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Steve couldn’t get to sleep.');
      this.render(data.bedtime);
    } catch (error) {
      this.get('lock-status').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  fallAsleep() {
    this.stopWatching();
    this.overlay.hidden = false;
    this.overlay.dataset.phase = 'asleep';
    this.setMini(false);
    this.get('title').textContent = 'Shhh… Steve is sleeping';
    this.get('subtitle').textContent = 'He’s tucking his memories in for the night.';
    this.get('wake').hidden = true;
    this.get('minimize').hidden = false;
    this.get('done').hidden = true;
  }

  /** Each step as a glowing row: done ones keep their outcome, the current one twinkles, later ones wait. */
  renderSteps(current, run) {
    const list = this.get('steps');
    list.replaceChildren();
    const at = BEDTIME_STEPS.findIndex(step => step.id === current);
    for (const [index, step] of BEDTIME_STEPS.entries()) {
      const row = this.el('li', null, 'bedtime-step');
      const outcome = run ? stepOutcome(step.id, run.steps?.[step.id]) : null;
      row.dataset.state = run ? (outcome?.failed ? 'failed' : 'done') : index < at ? 'done' : index === at ? 'now' : 'waiting';
      row.append(this.el('span', step.glyph, 'bedtime-step-glyph'), this.el('span', index === at && !run ? `${step.asleep}…` : step.label, 'bedtime-step-label'));
      if (outcome) row.append(this.el('span', outcome.text, 'bedtime-step-outcome'));
      list.append(row);
    }
    const now = BEDTIME_STEPS[at];
    this.get('pill-text').textContent = now ? `💤 Steve is asleep · ${now.label}` : '💤 Steve is asleep';
  }

  wake(run) {
    this.overlay.hidden = false;
    this.setMini(false);
    this.overlay.dataset.phase = 'awake';
    const summary = wakeSummary(run);
    this.renderSteps(null, run || {});
    this.get('title').textContent = summary.failed ? 'Steve tossed and turned' : '☀️ Good morning, Steve!';
    this.get('subtitle').textContent = summary.failed
      ? 'His night didn’t go to plan, but chat is open again. He’ll get sleepy again in a while.'
      : 'He slept on everything you talked about.';
    const wakeCard = this.get('wake');
    wakeCard.hidden = false;
    this.get('dream-title').textContent = summary.dream ? `He dreamed “${summary.dream.title}”` : 'No new dream this time.';
    const chips = this.get('chips');
    chips.replaceChildren(...summary.chips.map(chip => {
      const node = this.el('span', null, 'bedtime-chip');
      node.append(this.el('span', chip.glyph, 'bedtime-chip-glyph'), chip.text);
      return node;
    }));
    this.get('missed').textContent = summary.missed.length ? `Didn’t finish: ${summary.missed.join(', ')}` : '';
    this.get('minimize').hidden = true;
    this.get('done').hidden = false;
    this.dreamId = summary.dream?.id ?? null;
    this.showId = null;
    this.get('watch').hidden = !this.dreamId;
    this.get('watch').disabled = true;
    this.get('watch-status').textContent = '';
    if (this.dreamId) this.watchForShow();
    if (!summary.failed) {
      fireworks(this.get('card'));
      setTimeout(() => fireworks(this.get('card')), 900);
    }
  }

  /** The dream's show is made after he wakes: pictures, then his voice. Watch lights up when it's ready. */
  watchForShow() {
    this.stopWatching();
    const check = async () => {
      try {
        const response = await fetch('/api/dreams');
        const data = await response.json();
        const show = data.shows?.find(item => item.dreamId === this.dreamId);
        const making = data.making?.dreamId === this.dreamId ? data.making : null;
        const status = this.get('watch-status');
        if (show?.status === 'ready') {
          this.showId = show.id;
          this.get('watch').disabled = false;
          status.textContent = 'His dream is ready to watch.';
          this.stopWatching();
          return;
        }
        status.textContent = show?.status === 'failed' ? 'His dream show couldn’t be made. Try it from Dreams.'
          : making ? `Painting his dream… ${making.step || ''}`.trim() : 'Getting his dream ready…';
        if (show?.status === 'failed') this.stopWatching();
      } catch {
        this.get('watch-status').textContent = 'Getting his dream ready…';
      }
    };
    void check();
    this.showTimer = setInterval(check, 4000);
  }

  stopWatching() {
    clearInterval(this.showTimer);
    this.showTimer = null;
  }

  async watch() {
    if (!this.showId) return;
    const button = this.get('watch');
    button.disabled = true;
    try {
      const response = await fetch(`/api/dreams/shows/${this.showId}/play`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'The show couldn’t start.');
      this.get('watch-status').textContent = 'Playing on the stage ✨';
      this.close();
    } catch (error) {
      this.get('watch-status').textContent = error.message;
      button.disabled = false;
    }
  }

  setMini(mini) {
    this.overlay.classList.toggle('is-mini', mini);
    this.get('pill').hidden = !mini;
  }

  close() {
    this.stopWatching();
    this.overlay.hidden = true;
    this.overlay.dataset.phase = '';
  }
}
