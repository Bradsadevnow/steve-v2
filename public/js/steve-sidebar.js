export class SteveSidebar {
  constructor(document) {
    this.mood = document.getElementById('steve-mood');
    this.toggle = document.getElementById('steve-sidebar-toggle');
    this.affectPanel = document.getElementById('steve-affect');
    const stats = { outlook: 'valence', energy: 'arousal', edge: 'irritation' };
    this.stats = Object.entries(stats).map(([name, field]) => ({
      field,
      row: document.getElementById('steve-' + name),
      meter: document.getElementById('steve-' + name + '-meter'),
      value: document.getElementById('steve-' + name + '-value'),
    }));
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
