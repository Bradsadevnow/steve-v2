const dateLabel = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const activityLabels = { open_conversation: 'Open conversation', conversation_starters: 'Conversation Starters',
  premise_deck: 'Premise Deck', legacy_unknown: 'Earlier conversation' };

async function requestDream(path = '', body) {
  const response = await fetch('/api/dreams' + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || 'Dreams are unavailable.');
  return data;
}

export class DreamControls {
  constructor(document) {
    this.document = document;
    this.get = id => document.getElementById('dream-' + id);
    this.form = this.get('source-form');
    this.exchange = this.get('exchange');
    this.status = this.get('status');
    this.generate = this.get('generate');
    this.keep = this.get('keep');
    this.discard = this.get('discard');
    this.form.addEventListener('submit', event => {
      event.preventDefault();
      this.mutate('/preview', { exchangeId: Number(this.exchange.value) });
    });
    this.exchange.addEventListener('change', () => this.updateButtons());
    this.keep.addEventListener('click', () => this.mutate('/keep', { draftId: this.state?.draft?.id }));
    this.discard.addEventListener('click', () => this.mutate('/discard', { draftId: this.state?.draft?.id }));
  }

  async load() {
    if (this.busy) return;
    this.busy = true;
    this.updateButtons();
    try {
      this.state = await requestDream();
      this.render();
      this.status.textContent = !this.state.sources.length ? 'Save an exchange from Chat to use it here.'
        : this.state.available ? '' : 'Configure Steve’s GPT connection to generate a preview.';
    } catch (error) {
      this.status.textContent = error.message;
    } finally {
      this.busy = false;
      this.updateButtons();
    }
  }

  async mutate(path, body) {
    if (this.busy || !this.state) return;
    this.busy = true;
    this.status.textContent = path === '/preview' ? 'Steve is dreaming…' : '';
    this.updateButtons();
    try {
      const result = await requestDream(path, body);
      this.state = path === '/preview' ? { ...this.state, draft: result.draft } : result;
      this.render();
      this.status.textContent = path === '/keep' ? 'Dream saved.' : '';
    } catch (error) {
      this.status.textContent = error.message;
    } finally {
      this.busy = false;
      this.updateButtons();
    }
  }

  updateButtons() {
    const hasSources = Boolean(this.state?.sources.length);
    const hasDraft = Boolean(this.state?.draft);
    this.exchange.disabled = this.busy || hasDraft || !hasSources;
    this.generate.disabled = this.exchange.disabled || !this.exchange.value || !this.state?.available;
    this.generate.title = this.state?.available ? '' : 'Steve needs a configured GPT connection.';
    this.keep.disabled = this.busy || !hasDraft;
    this.discard.disabled = this.keep.disabled;
  }

  render() {
    const { sources, dreams, draft } = this.state;
    const selected = draft?.sourceExchangeId || Number(this.exchange.value);
    this.exchange.innerHTML = '';
    for (const source of sources) {
      const option = this.document.createElement('option');
      option.value = String(source.id);
      const activities = source.activities.map(id => activityLabels[id] || id).join(', ');
      option.textContent = [`Exchange #${source.id}`, activities, `${source.turnCount} turns`, dateLabel(source.createdAt)].filter(Boolean).join(' · ');
      this.exchange.append(option);
    }
    this.exchange.value = String(sources.some(source => source.id === selected) ? selected : sources[0]?.id ?? '');

    this.get('draft').hidden = !draft;
    this.get('draft-title').textContent = draft?.title || '';
    this.get('draft-source').textContent = draft
      ? [`Exchange #${draft.sourceExchangeId}`, `${draft.turnCount} turns`, draft.model].join(' · ') : '';
    this.get('draft-story').textContent = draft?.dream || '';
    this.get('draft-motifs').hidden = !draft?.motifs.length;
    this.get('draft-motifs').textContent = draft?.motifs.join(' · ') || '';

    const archive = this.get('archive');
    archive.innerHTML = '';
    if (!dreams.length) archive.textContent = 'No saved dreams yet.';
    for (const item of dreams) {
      const record = this.document.createElement('details');
      record.className = 'dream-record';
      const heading = this.document.createElement('summary');
      heading.textContent = item.title || 'Sleep summary';
      const provenance = this.document.createElement('p');
      provenance.className = 'subtext';
      provenance.textContent = [dateLabel(item.createdAt), item.sourceExchangeId ? `Exchange #${item.sourceExchangeId}` : '',
        `${item.turnCount} turns`, item.model].filter(Boolean).join(' · ');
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
      archive.append(record);
    }
  }
}
