import { AFFECT_STATS } from './steve-sidebar.js';

export class StageMoodDemo {
  constructor(document, { applyMood, enterPreview, exitPreview }) {
    this.applyMood = applyMood;
    this.enterPreview = enterPreview;
    this.exitPreview = exitPreview;
    this.dialog = document.getElementById('stage-mood-demo');
    this.toggle = document.getElementById('stage-mood-toggle');
    this.help = document.getElementById('stage-mood-help');
    this.sliders = new Map(Object.keys(AFFECT_STATS).map(key => [key, document.getElementById('demo-' + key)]));
    this.outputs = new Map(Object.keys(AFFECT_STATS).map(key => [key, document.getElementById('demo-' + key + '-value')]));
    for (const [key, input] of this.sliders) {
      const describe = () => { this.help.textContent = AFFECT_STATS[key].help; };
      input.addEventListener('focus', describe);
      input.addEventListener('input', () => {
        describe();
        this.preview();
      });
    }
    this.toggle.addEventListener('click', () => this.togglePreview());
    document.getElementById('stage-mood-baseline').addEventListener('click', () => {
      this.setSliders(this.liveMood.baseline);
      this.preview();
    });
    document.getElementById('stage-mood-live').addEventListener('click', () => this.closePreview());
    document.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (key === 'm' || (key === 'escape' && this.active)) {
        if (this.toggle.disabled) return;
        event.preventDefault();
        this.togglePreview();
      }
    });
  }

  get active() { return this.dialog.open; }

  setLiveMood(mood) {
    if (!mood?.baseline) return;
    this.liveMood = mood;
    this.toggle.disabled = false;
    if (!this.active) this.applyMood(mood);
  }

  setSliders(mood) {
    for (const [key, input] of this.sliders) input.value = mood[key];
  }

  preview() {
    const values = {};
    for (const [key, input] of this.sliders) {
      values[key] = input.valueAsNumber;
      this.outputs.get(key).textContent = values[key].toFixed(2);
    }
    this.applyMood({ ...values, baseline: this.liveMood.baseline });
  }

  togglePreview() {
    if (this.active) {
      this.closePreview();
      return;
    }
    if (!this.liveMood) return;
    this.setSliders(this.liveMood);
    this.dialog.show();
    this.toggle.setAttribute('aria-expanded', 'true');
    this.enterPreview();
    this.preview();
  }

  closePreview() {
    this.dialog.close();
    this.toggle.setAttribute('aria-expanded', 'false');
    this.exitPreview();
    this.applyMood(this.liveMood);
    this.toggle.focus();
  }
}
