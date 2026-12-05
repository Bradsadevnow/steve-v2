const endpoint = '/api/memory/exchanges';
const actionLabel = { new: 'New memory', support: 'More evidence', correction: 'Possible correction' };
const dateTime = timestamp => new Date(timestamp).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || 'Conversation memory is unavailable.');
  return data;
}

function stateLabel(exchange) {
  if (exchange.status === 'pending') return `Proposals pending · ${exchange.pendingCount}`;
  if (exchange.status === 'complete') return exchange.proposalCount ? 'Complete' : 'Complete · No memories found';
  return exchange.status === 'processing' ? 'Extracting…' : 'Unprocessed';
}

function element(document, tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function appendMemoryEvidence(document, parent, evidence, activityLabel) {
  if (!evidence.length) return;
  const group = element(document, 'div', undefined, 'memory-evidence');
  group.append(element(document, 'h4', 'Supporting quotes'));
  for (const item of evidence) {
    const figure = element(document, 'figure');
    const caption = element(document, 'figcaption', `Message #${item.turn_id} · ${activityLabel(item.activity_id)} · `, 'subtext');
    const time = element(document, 'time', dateTime(item.turn_at));
    time.dateTime = item.turn_at;
    time.title = item.turn_at;
    caption.append(time);
    figure.append(element(document, 'blockquote', item.quote), caption);
    group.append(figure);
  }
  parent.append(group);
}

export class MemoryConversations {
  constructor(document, { activityLabel, onDecision }) {
    this.document = document;
    this.activityLabel = activityLabel;
    this.onDecision = onDecision;
    const get = id => document.getElementById(`memory-exchange-${id}`);
    this.select = get('select');
    this.form = get('form');
    this.state = get('state');
    this.extract = get('extract');
    this.remove = get('delete');
    this.status = get('status');
    this.summary = get('summary');
    this.preview = get('preview');
    this.turns = get('turns');
    this.proposals = get('proposals');
    this.panel = document.getElementById('memory-conversations');
    this.exchanges = [];
    this.detail = null;
    this.version = 0;
    this.select.addEventListener('change', () => this.loadDetail(Number(this.select.value)));
    this.form.addEventListener('submit', event => {
      event.preventDefault();
      this.extractSelected();
    });
    this.remove.addEventListener('click', () => this.deleteSelected());
  }

  setVisible(visible) {
    this.visible = visible;
    if (visible && !this.busy) this.load();
    else clearTimeout(this.pollTimer);
  }

  async load(preferred = Number(this.select.value)) {
    try {
      const result = await request(endpoint);
      if (!this.visible || this.busy) return;
      this.exchanges = result.exchanges;
      this.available = result.available;
      this.renderOptions(preferred);
      if (this.select.value) await this.loadDetail(Number(this.select.value));
      else this.render();
    } catch (error) {
      this.status.textContent = error.message;
    }
  }

  open(id) {
    this.panel.scrollIntoView({ block: 'nearest' });
    if (!this.busy) this.load(id);
  }

  renderOptions(preferred) {
    this.select.innerHTML = '';
    if (!this.exchanges.length) {
      const option = element(this.document, 'option', 'No saved conversations');
      option.value = '';
      this.select.append(option);
      this.select.value = '';
      return;
    }
    for (const exchange of this.exchanges) {
      const option = element(this.document, 'option',
        `#${exchange.id} · ${dateTime(exchange.createdAt)} · ${stateLabel(exchange)}${exchange.preview ? ` · ${exchange.preview.replace(/\s+/gu, ' ').slice(0, 65)}` : ''}`);
      option.value = String(exchange.id);
      this.select.append(option);
    }
    this.select.value = String(this.exchanges.some(exchange => exchange.id === preferred) ? preferred : this.exchanges[0].id);
  }

  async loadDetail(id, { quiet = false } = {}) {
    clearTimeout(this.pollTimer);
    const version = ++this.version;
    if (!quiet) {
      this.detail = null;
      this.preview.open = false;
      this.status.textContent = 'Loading conversation…';
      this.renderContent();
    }
    this.updateButtons();
    try {
      const { exchange } = await request(`${endpoint}/${id}`);
      if (version === this.version) this.setDetail(exchange);
    } catch (error) {
      if (version === this.version) {
        this.render();
        this.status.textContent = error.message;
      }
    }
  }

  setDetail(exchange) {
    this.detail = exchange;
    this.exchanges = this.exchanges.map(item => item.id === exchange.id ? exchange : item);
    this.renderOptions(exchange.id);
    this.render();
  }

  render() {
    this.status.textContent = !this.exchanges.length ? 'Use Save for training in Chat to bring a conversation here.'
      : this.detail?.status === 'unprocessed' && !this.available ? 'Configure Steve’s GPT connection to extract memories.' : '';
    this.renderContent();
    this.updateButtons();
    clearTimeout(this.pollTimer);
    if (this.visible && this.detail?.status === 'processing' && !this.busy) {
      this.pollTimer = setTimeout(() => this.loadDetail(this.detail.id, { quiet: true }), 2000);
    }
  }

  updateButtons() {
    this.select.disabled = Boolean(this.busy || !this.exchanges.length);
    this.extract.disabled = Boolean(this.busy || !this.available || this.detail?.status !== 'unprocessed');
    this.extract.hidden = Boolean(this.detail && !['unprocessed', 'processing'].includes(this.detail.status));
    this.remove.disabled = Boolean(this.busy || !this.detail || this.detail.status === 'processing');
  }

  renderContent() {
    const detail = this.detail;
    this.state.hidden = !detail;
    this.state.textContent = detail ? stateLabel(detail) : '';
    this.state.dataset.state = detail?.status || '';
    this.summary.textContent = detail
      ? [`${detail.turnCount} messages`, ...detail.activities.map(this.activityLabel)].join(' · ') : '';
    this.preview.hidden = !detail;
    this.turns.innerHTML = '';
    this.proposals.innerHTML = '';
    if (!detail) return;
    for (const turn of detail.turns) {
      const row = element(this.document, 'div', undefined, 'memory-exchange-turn');
      row.append(
        element(this.document, 'p', `${{ user: 'You', assistant: 'Steve' }[turn.role] || 'Activity'} · Message #${turn.id} · ${this.activityLabel(turn.activityId)}`, 'subtext'),
        element(this.document, 'p', turn.text, 'memory-exchange-text'),
      );
      this.turns.append(row);
    }
    for (const proposal of detail.proposals) this.renderProposal(proposal);
  }

  renderProposal(proposal) {
    const pending = proposal.status === 'pending';
    const row = element(this.document, 'article', undefined, 'memory-item memory-exchange-proposal');
    const meta = [actionLabel[proposal.action], pending ? '' : proposal.status === 'approved' ? 'Approved' : 'Dismissed'].filter(Boolean);
    row.append(element(this.document, 'p', meta.join(' · '), 'memory-meta-tag'),
      element(this.document, 'h3', proposal.fact), element(this.document, 'p', proposal.rationale, 'subtext'));
    if (proposal.action === 'correction') row.append(element(this.document, 'p', `Current memory · ${proposal.target}`, 'subtext'));
    appendMemoryEvidence(this.document, row, proposal.evidence, this.activityLabel);
    if (pending) {
      const actions = element(this.document, 'div', undefined, 'row');
      for (const [decision, label] of [['approved', 'Approve'], ['rejected', 'Dismiss']]) {
        const button = element(this.document, 'button', label, `btn sm ${decision === 'approved' ? 'primary' : 'quiet'}`);
        button.type = 'button';
        button.disabled = Boolean(this.busy);
        button.addEventListener('click', () => this.decide(proposal.id, decision));
        actions.append(button);
      }
      row.append(actions);
    }
    this.proposals.append(row);
  }

  async extractSelected() {
    if (this.busy || this.detail?.status !== 'unprocessed' || !this.available) return;
    const id = this.detail.id;
    this.busy = true;
    this.state.textContent = 'Extracting…';
    this.state.dataset.state = 'processing';
    this.status.textContent = '';
    this.updateButtons();
    try {
      const { exchange } = await request(`${endpoint}/${id}/extract`, { method: 'POST' });
      this.busy = false;
      this.setDetail(exchange);
    } catch (error) {
      this.busy = false;
      this.render();
      this.status.textContent = error.message;
    }
  }

  async deleteSelected() {
    if (this.busy || !this.detail || this.detail.status === 'processing') return;
    const { id, turnCount } = this.detail;
    const confirmed = this.document.defaultView?.confirm(
      `Delete saved conversation #${id} (${turnCount} messages)? Its dream and any pending or dismissed suggestions from it are removed too. This can't be undone.`);
    if (!confirmed) return;
    this.busy = true;
    this.status.textContent = '';
    this.updateButtons();
    try {
      await request(`${endpoint}/${id}`, { method: 'DELETE' });
      this.busy = false;
      this.detail = null;
      await this.load(0);
      this.status.textContent = `Deleted conversation #${id}.`;
    } catch (error) {
      this.busy = false;
      this.render();
      this.status.textContent = error.message;
    }
  }

  async decide(id, decision) {
    if (this.busy) return;
    this.busy = true;
    this.status.textContent = '';
    this.updateButtons();
    this.renderContent();
    try {
      const result = await request('/api/proposals/review', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, decision }),
      });
      this.onDecision(result.brain);
      this.busy = false;
      await this.loadDetail(this.detail.id, { quiet: true });
    } catch (error) {
      this.busy = false;
      this.render();
      this.status.textContent = error.message;
    }
  }
}
