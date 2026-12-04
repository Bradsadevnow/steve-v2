export const AFFECT_STATS = {
  valence: { label: 'Valence', help: 'How positive or negative Steve feels (−1 to 1). Higher values open his resting chest posture and add a slight smile. Lower values draw his chest in.' },
  arousal: { label: 'Arousal', help: 'How activated Steve feels (0 to 1). Higher values speed up his idle rhythm and make procedural breathing, sway, and nods bigger.' },
  irritation: { label: 'Irritation', help: 'How bothered Steve feels (0 to 1). Higher values quiet his small eye movements and add brow and shoulder tension.' },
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
  constructor(document) {
    this.mood = document.getElementById('steve-mood');
    this.toggle = document.getElementById('steve-sidebar-toggle');
    this.affectPanel = document.getElementById('steve-affect');
    this.stats = Object.keys(AFFECT_STATS).map(field => ({
      field,
      row: document.getElementById('steve-' + field),
      meter: document.getElementById('steve-' + field + '-meter'),
      value: document.getElementById('steve-' + field + '-value'),
    }));
    attachAffectHelp(document);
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
  }
}
