const byId = id => document.getElementById(id);
const dialog = byId('premise-editor');
const list = byId('premise-list');
const search = byId('premise-search');
const count = byId('premise-count');
const fields = byId('premise-fields');
const text = byId('premise-text');
const enabled = byId('premise-enabled');
const add = byId('premise-add');
const first = byId('premise-first');
const earlier = byId('premise-earlier');
const later = byId('premise-later');
const removeDraft = byId('premise-remove-draft');
const save = byId('premise-save');
const close = byId('premise-close');
const status = byId('premise-status');
const error = byId('premise-error');
const topic = byId('premise-topic');
const help = byId('premise-editor-help');

let cards = [];
let topics = [];
let deletedIds = [];
let questionMode = false;
let revision = null;
let selected = 0;
let dirty = false;
let busy = false;

function renderList() {
  list.replaceChildren();
  const filter = search.value.trim().toLowerCase();
  const topicNames = new Map(topics.map(entry => [entry.id, entry.label]));
  cards.forEach((card, index) => {
    const question = card.text.trim() || 'New card';
    const label = questionMode ? `${topicNames.get(card.topic_id) || ''} · ${question}` : question;
    if (filter && !label.toLowerCase().includes(filter)) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.title = label;
    button.setAttribute('aria-pressed', String(index === selected));
    button.setAttribute('data-excluded', String(!card.enabled));
    button.disabled = busy;
    const position = document.createElement('span');
    position.textContent = String(index + 1);
    position.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'premise-list-text';
    name.textContent = label;
    button.append(position, name);
    if (!card.enabled) {
      const skipped = document.createElement('span');
      skipped.className = 'premise-list-skip subtext';
      skipped.textContent = 'Skipped';
      button.appendChild(skipped);
    }
    button.addEventListener('click', () => {
      selected = index;
      render();
      text.focus();
    });
    list.appendChild(button);
  });
  if (!list.children.length && cards.length) {
    list.textContent = 'No matching cards.';
  }
  count.textContent = cards.length ? `${cards.filter(card => card.enabled).length} included of ${cards.length}` : '';
}

function syncButtons() {
  const card = cards[selected];
  fields.disabled = !card || busy;
  add.disabled = revision === null || busy || cards.length >= (questionMode ? 600 : 300);
  save.disabled = !dirty || busy;
  close.disabled = busy;
  close.textContent = dirty ? 'Cancel' : 'Close';
  first.disabled = earlier.disabled = selected === 0;
  later.disabled = selected >= cards.length - 1;
  removeDraft.hidden = !card;
  removeDraft.textContent = card?.id == null ? 'Discard new card' : 'Delete card';
}

function render() {
  const card = cards[selected];
  text.value = card?.text || '';
  enabled.checked = card?.enabled === true;
  topic.value = card?.topic_id || '';
  renderList();
  syncButtons();
}

function markEdited() {
  dirty = true;
  status.textContent = '';
  error.textContent = '';
  syncButtons();
  renderList();
}

async function request(options) {
  const response = await fetch(questionMode ? '/api/starter-deck' : '/api/premise-deck', options);
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || 'Could not load or save the deck.');
  return result;
}

byId('manage-premises').addEventListener('click', async () => {
  questionMode = byId('starter-format').value === 'conversation_starters';
  byId('premise-topic-field').hidden = !questionMode;
  byId('premise-order-buttons').hidden = questionMode;
  byId('premise-editor-title').textContent = questionMode ? 'Manage questions' : 'Manage positions';
  help.textContent = questionMode ? 'Saved changes apply to the next round.' : 'Test order follows this list. Saved changes apply to the next round.';
  cards = [];
  topics = [];
  deletedIds = [];
  topic.replaceChildren();
  revision = null;
  search.value = '';
  selected = 0;
  dirty = false;
  busy = true;
  error.textContent = '';
  status.textContent = 'Loading cards…';
  dialog.showModal();
  render();
  try {
    ({ cards, revision, topics = [] } = await request());
    for (const entry of topics) {
      const option = document.createElement('option');
      option.value = entry.id;
      option.textContent = entry.label;
      topic.append(option);
    }
    status.textContent = '';
  } catch (err) {
    error.textContent = err.message;
    status.textContent = '';
  } finally {
    busy = false;
    render();
  }
});

search.addEventListener('input', renderList);
text.addEventListener('input', () => {
  cards[selected].text = text.value;
  markEdited();
});
enabled.addEventListener('change', () => {
  cards[selected].enabled = enabled.checked;
  markEdited();
});
topic.addEventListener('change', () => {
  cards[selected].topic_id = topic.value;
  markEdited();
});
add.addEventListener('click', () => {
  const topic_id = cards[selected]?.topic_id || topics[0]?.id;
  cards.push({ id: null, text: '', enabled: true, ...(questionMode ? { topic_id } : {}) });
  selected = cards.length - 1;
  search.value = '';
  markEdited();
  render();
  text.focus();
});
removeDraft.addEventListener('click', () => {
  const card = cards[selected];
  if (!card) return;
  if (card.id != null) deletedIds.push(card.id);
  cards.splice(selected, 1);
  selected = Math.max(0, Math.min(selected, cards.length - 1));
  markEdited();
  render();
  text.focus();
});

function moveCard(index, control) {
  if (index < 0 || index >= cards.length || index === selected) return;
  const [card] = cards.splice(selected, 1);
  cards.splice(index, 0, card);
  selected = index;
  markEdited();
  list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  if (control.disabled) text.focus();
}
first.addEventListener('click', () => moveCard(0, first));
earlier.addEventListener('click', () => moveCard(selected - 1, earlier));
later.addEventListener('click', () => moveCard(selected + 1, later));
close.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });

save.addEventListener('click', async () => {
  const blank = cards.findIndex(card => !card.text.trim());
  if (blank !== -1) {
    selected = blank;
    search.value = '';
    error.textContent = 'Enter card text or discard the blank card.';
    render();
    text.focus();
    return;
  }
  if (!cards.some(card => card.enabled)) {
    error.textContent = 'Keep at least one card in the deck.';
    return;
  }
  busy = true;
  error.textContent = '';
  status.textContent = 'Saving…';
  syncButtons();
  renderList();
  try {
    ({ cards, revision } = await request({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision, cards, deletedIds }),
    }));
    deletedIds = [];
    dirty = false;
    status.textContent = 'Saved for the next round.';
  } catch (err) {
    error.textContent = err.message;
    status.textContent = '';
  } finally {
    busy = false;
    render();
  }
});
