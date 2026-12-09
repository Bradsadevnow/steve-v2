// Bedtime on the stage: the lights go down, Steve yawns and falls asleep under a moon with drifting Zzz's and a lullaby,
// and the step he's on glows softly at the bottom. When he wakes, morning light, fireworks and a good-morning banner.
import { BEDTIME_STEPS, wakeSummary } from './bedtime.js';

export class StageBedtime {
  constructor(document, { runtime, whimsy, isReady = () => true }) {
    this.document = document;
    this.runtime = runtime;
    this.whimsy = whimsy;
    this.isReady = isReady;
    this.night = document.getElementById('stage-night');
    this.step = document.getElementById('stage-night-step');
    this.morning = document.getElementById('stage-morning');
    this.morningDream = document.getElementById('stage-morning-dream');
    this.asleep = false;
    this.due = false;
  }

  apply(bedtime) {
    if (!bedtime) return;
    this.due = Boolean(bedtime.due);
    this.document.body.classList.toggle('bedtime-due', this.due && !bedtime.running);
    if (bedtime.running && !this.asleep) this.sleep();
    if (bedtime.running) {
      const step = BEDTIME_STEPS.find(item => item.id === bedtime.step);
      this.step.textContent = step ? `${step.glyph} ${step.asleep}…` : '💤 Drifting off…';
    } else if (this.asleep) {
      this.wake(bedtime.lastRun);
    }
  }

  sleep() {
    this.asleep = true;
    clearTimeout(this.morningTimer);
    this.morning.hidden = true;
    this.document.body.classList.remove('bedtime-morning');
    this.document.body.classList.add('bedtime-night');
    this.night.hidden = false;
    if (this.isReady()) this.runtime.setSleeping(true);
    this.whimsy.startLullaby();
  }

  wake(run) {
    this.asleep = false;
    this.document.body.classList.remove('bedtime-night');
    this.night.hidden = true;
    this.runtime.setSleeping(false);
    this.whimsy.endLullaby();
    const summary = wakeSummary(run);
    if (summary.failed) return;
    this.document.body.classList.add('bedtime-morning');
    this.morningDream.textContent = summary.dream ? `He dreamed “${summary.dream.title}”` : 'He slept on everything you talked about.';
    this.morning.hidden = false;
    if (this.isReady()) {
      this.runtime.triggerBurst('fireworks_joy');
      setTimeout(() => this.runtime.triggerBurst('fireworks'), 1100);
    }
    clearTimeout(this.morningTimer);
    this.morningTimer = setTimeout(() => {
      this.morning.hidden = true;
      this.document.body.classList.remove('bedtime-morning');
    }, 9000);
  }
}
