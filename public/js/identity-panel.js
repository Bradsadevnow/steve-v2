// The Identity page: the prompt text Steve gets about who he is, the last full prompt he was sent,
// and the past versions of his notes. The charter and current notes render from the brain snapshot.
import { renderIdentityMarkdown } from './consolidation-panel.js';

const when = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const EMPTY_NOTES = '- No sleep-cycle notes yet.';

export class IdentityPanel {
  constructor(document) {
    this.document = document;
    const get = id => document.getElementById(id);
    this.versionPill = get('identity-version-pill');
    this.conversationPrompt = get('identity-conversation-prompt');
    this.lastMeta = get('identity-last-meta');
    this.lastPrompt = get('identity-last-prompt');
    this.versions = get('identity-versions');
    get('identity-last-refresh').addEventListener('click', () => this.load());
  }

  setVisible(visible) {
    if (visible) this.load();
  }

  async load() {
    try {
      const response = await fetch('/api/identity');
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Identity is unavailable.');
      this.render(data);
    } catch (error) {
      this.lastMeta.textContent = error.message;
    }
  }

  render({ conversationPrompt, lastPrompt, versions }) {
    this.conversationPrompt.textContent = conversationPrompt;
    const written = versions.filter(version => !version.content.trim().endsWith(EMPTY_NOTES));
    this.versionPill.hidden = !written.length;
    this.versionPill.textContent = `Notes v${written.length}`;

    if (lastPrompt) {
      this.lastMeta.textContent = [when(lastPrompt.at), lastPrompt.activity,
        `${lastPrompt.recalled} ${lastPrompt.recalled === 1 ? 'memory' : 'memories'} recalled`,
        `then ${lastPrompt.historyMessages} conversation ${lastPrompt.historyMessages === 1 ? 'message' : 'messages'}`,
        `version ${lastPrompt.promptVersion}`].filter(Boolean).join(' · ');
      this.lastPrompt.textContent = lastPrompt.systemPrompt;
      this.lastPrompt.hidden = false;
    } else {
      this.lastMeta.textContent = 'Steve hasn’t replied since he started. Say something in Chat, then refresh.';
      this.lastPrompt.textContent = '';
      this.lastPrompt.hidden = true;
    }

    this.versions.innerHTML = '';
    if (!written.length) {
      const empty = this.document.createElement('li');
      empty.className = 'memory-empty cute-empty';
      empty.textContent = 'No notes approved yet.';
      this.versions.append(empty);
    }
    written.forEach((version, index) => {
      const item = this.document.createElement('li');
      const folded = this.document.createElement('details');
      folded.className = 'identity-version';
      if (index === 0) folded.dataset.current = 'true';
      const summary = this.document.createElement('summary');
      summary.textContent = `v${written.length - index} · ${when(version.createdAt)}${index === 0 ? ' · current' : ''}`;
      const body = this.document.createElement('div');
      body.className = 'identity-dossier';
      renderIdentityMarkdown(this.document, body, version.content);
      folded.append(summary, body);
      item.append(folded);
      this.versions.append(item);
    });
  }
}
