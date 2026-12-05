const dateLabel = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// Read-only view of Steve's dreams: one per consolidation run (older ones came from single saved conversations).
export class DreamControls {
  constructor(document) {
    this.document = document;
    this.panel = document.getElementById('dreams-panel');
    this.status = document.getElementById('dream-status');
    this.archive = document.getElementById('dream-archive');
    this.openIds = new Set();
  }

  async load() {
    clearTimeout(this.pollTimer);
    try {
      const response = await fetch('/api/dreams');
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Dreams are unavailable.');
      this.state = data;
      this.render();
      if ((data.dreaming.length || data.consolidating) && this.panel && !this.panel.hidden) {
        this.pollTimer = setTimeout(() => this.load(), 3000);
      }
    } catch (error) {
      this.status.textContent = error.message;
    }
  }

  statusText() {
    const { dreams, dreaming, failures, available, consolidating } = this.state;
    if (consolidating) return 'Steve is dreaming…';
    if (dreaming.length) {
      return `Steve is dreaming about saved conversation ${dreaming.map(id => '#' + id).join(', ')}…`;
    }
    if (failures.length) {
      return failures.map(item => `Couldn’t write a dream for conversation #${item.exchangeId}: ${item.error}`).join(' ');
    }
    if (!available) return 'Configure Steve’s GPT connection so he can dream.';
    return dreams.length ? '' : 'Steve dreams each time consolidation runs, from Memory & Identity.';
  }

  render() {
    const { dreams } = this.state;
    this.status.textContent = this.statusText();
    for (const record of this.archive.querySelectorAll('details[open]')) this.openIds.add(record.dataset.id);
    this.archive.innerHTML = '';
    if (!dreams.length) {
      const empty = this.document.createElement('p');
      empty.className = 'subtext cute-empty';
      empty.textContent = 'No dreams yet. Sweet ones are coming.';
      this.archive.append(empty);
    }
    dreams.forEach((item, index) => {
      const record = this.document.createElement('details');
      record.className = 'dream-record';
      record.dataset.id = String(item.id);
      record.open = this.openIds.has(record.dataset.id) || (index === 0 && !this.openIds.size);
      record.addEventListener('toggle', () => {
        if (record.open) this.openIds.add(record.dataset.id);
        else this.openIds.delete(record.dataset.id);
      });
      const heading = this.document.createElement('summary');
      heading.textContent = item.title || 'Untitled dream';
      const provenance = this.document.createElement('p');
      provenance.className = 'subtext';
      provenance.textContent = [dateLabel(item.createdAt), item.runId ? `Consolidation run #${item.runId}` : `From conversation #${item.sourceExchangeId}`,
        `${item.turnCount} messages`, item.model].filter(Boolean).join(' · ');
      const story = this.document.createElement('div');
      story.className = 'dream-story';
      story.textContent = item.dream;
      record.append(heading, provenance, story);
      if (item.motifs.length) {
        const motifs = this.document.createElement('p');
        motifs.className = 'subtext';
        motifs.textContent = item.motifs.join(' · ');
        record.append(motifs);
      }
      this.archive.append(record);
    });
  }
}
