import { feelingLabel } from './feelings.js';
import { burstFrom, feelingOf } from './sparkle.js';
import { MoodPrism } from './mood-prism.js';
import { MoodUniverse } from './mood-universe.js';

export const AFFECT_STATS = {
  joy: { label: 'Joy', help: 'How happy and warm Steve feels (0 to 1). Opens his posture, adds playful sway, and brightens Whimsy music.' },
  sadness: { label: 'Sadness', help: 'How down or reflective Steve feels (0 to 1). Lowers his gaze, softens idle motion, and quiets Whimsy dynamics.' },
  anger: { label: 'Anger', help: 'How frustrated or pushed Steve feels (0 to 1). Braces his shoulders, sharpens his brow, and adds edge to Whimsy harmony.' },
  anxiety: { label: 'Anxiety', help: 'How tense or uncertain Steve feels (0 to 1). Adds restless micro-fidgets and harmonic tension to Whimsy.' },
  excitement: { label: 'Excitement', help: 'How hyped and eager Steve feels (0 to 1). Leans him forward, livens idle bounce, and nudges Whimsy tempo up.' },
  curiosity: { label: 'Curiosity', help: 'How intrigued Steve feels (0 to 1). Tilts his head attentively and invites melodic exploration in Whimsy.' },
};

function attachAffectHelp(document) {
  for (const button of document.querySelectorAll('[data-affect-help]')) {
    const tooltip = document.createElement('span');
    tooltip.id = button.id + '-help';
    tooltip.className = 'affect-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.textContent = AFFECT_STATS[button.dataset.affectHelp].help;
    button.parentElement.append(tooltip);
    button.setAttribute('aria-describedby', tooltip.id);
    button.addEventListener('keydown', event => {
      if (event.key === 'Escape') button.setAttribute('data-dismissed', '');
    });
    button.addEventListener('blur', () => button.removeAttribute('data-dismissed'));
    button.parentElement.addEventListener('pointerleave', () => button.removeAttribute('data-dismissed'));
    button.addEventListener('click', () => {
      button.removeAttribute('data-dismissed');
      button.focus();
    });
  }
}

export class SteveSidebar {
  constructor(document, inspectTurn = () => {}) {
    this.document = document;
    this.mood = document.getElementById('steve-mood');
    this.toggle = document.getElementById('steve-sidebar-toggle');
    this.affectPanel = document.getElementById('steve-affect');
    this.reaction = document.getElementById('steve-reaction');
    this.reactionTurn = document.getElementById('steve-reaction-turn');
    this.appraisal = document.getElementById('steve-reaction-appraisal');
    this.cues = document.getElementById('steve-reaction-cues');
    this.reactionStatus = document.getElementById('steve-reaction-status');
    this.reactionTurn.addEventListener('click', () => {
      if (this.latestReply) inspectTurn(this.latestReply.trace_id, this.latestReply.trace_number, this.reactionTurn);
    });
    this.stats = Object.keys(AFFECT_STATS).map(field => ({
      field,
      row: document.getElementById('steve-' + field),
      meter: document.getElementById('steve-' + field + '-meter'),
      value: document.getElementById('steve-' + field + '-value'),
    }));
    attachAffectHelp(document);
    this.universe = new MoodUniverse(document);
    this.prism = new MoodPrism(document, { onOpen: () => this.universe.open() });
    this.expanded = false;
    this.toggle.addEventListener('click', () => {
      this.expanded = !this.expanded;
      this.toggle.setAttribute('aria-expanded', String(this.expanded));
    });
  }

  setBrain(brain) {
    const affect = brain.affect;
    if (affect?.mood) {
      const label = affect.mood.charAt(0).toUpperCase() + affect.mood.slice(1);
      this.mood.textContent = label;
      this.toggle.textContent = 'Steve · ' + label;
      // The mood colours the aura around his name.
      this.mood.dataset.mood = affect.mood;
      this.toggle.dataset.mood = affect.mood;
    }
    let hasStats = false;
    for (const stat of this.stats) {
      const value = affect?.[stat.field];
      stat.row.hidden = !Number.isFinite(value);
      if (stat.row.hidden) continue;
      hasStats = true;
      stat.meter.value = value;
      stat.value.textContent = value.toFixed(2);
    }
    this.affectPanel.hidden = !hasStats;
    if (hasStats) {
      const moodKey = this.stats.map(stat => affect[stat.field]).join(',');
      this.prism.update(affect);
      if (moodKey !== this.moodKey && this.moodKey !== undefined) this.universe.refreshIfOpen();
      this.moodKey = moodKey;
    }

    const latest = brain.stmTurns?.findLast(turn => turn.role === 'assistant');
    const reply = latest?.trace_id ? latest : null;
    if (reply?.trace_id === this.latestReply?.trace_id) {
      this.setPlayback(reply?.trace_id, brain.replyPlayback);
      return;
    }
    this.latestReply = reply;
    this.replyPlayback = reply ? brain.replyPlayback : null;
    this.renderReaction();
  }

  setPlayback(turnId, playback) {
    if (!playback || turnId !== this.latestReply?.trace_id
      || (this.replyPlayback?.eventId ?? 0) >= playback.eventId) return;
    this.replyPlayback = playback;
    this.renderReaction();
  }

  renderReaction() {
    const turn = this.latestReply;
    this.reaction.hidden = !turn;
    if (!turn) return;

    this.reactionTurn.textContent = `Turn #${turn.trace_number}`;
    this.reactionTurn.setAttribute('aria-label', `Inspect turn ${turn.trace_number}`);
    this.appraisal.hidden = !turn.trace_reaction;
    if (turn.trace_reaction) this.appraisal.dataset.feeling = feelingOf(turn.trace_reaction);
    else delete this.appraisal.dataset.feeling;
    this.appraisal.textContent = turn.trace_reaction
      ? [feelingLabel(turn.trace_reaction),
        Number.isFinite(turn.trace_intensity) ? `${turn.trace_intensity}/5` : ''].filter(Boolean).join(' · ')
      : '';

    const labels = { playing: 'Playing', played: 'Played', interrupted: 'Interrupted' };
    const cues = this.replyPlayback?.cues || [];
    const observed = cues.filter(cue => Object.hasOwn(labels, cue.status));
    this.cues.innerHTML = '';
    // A move that just started playing on the stage pops in.
    const first = this.shownCues === undefined;
    const before = this.shownCues ?? new Set();
    this.shownCues = new Set(observed.map(cue => `${turn.trace_id}:${cue.index}`));
    for (const cue of observed) {
      const row = this.document.createElement('li');
      const name = this.document.createElement('span');
      name.textContent = cue.label || cue.id;
      const status = this.document.createElement('span');
      status.className = 'subtext';
      status.textContent = labels[cue.status];
      row.append(name, status);
      this.cues.append(row);
      if (!first && !before.has(`${turn.trace_id}:${cue.index}`)) {
        status.classList.add('is-popping');
        burstFrom(status, { count: 7, speed: 90, size: 4 });
      }
    }
    this.reactionStatus.textContent = observed.length ? ''
      : cues.some(cue => cue.status === 'queued') ? 'Waiting for the stage…' : 'No stage cue played.';
    this.reactionStatus.title = this.replyPlayback?.reason || '';
  }
}
