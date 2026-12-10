import { burst, sparkleMotion, sparkleOrigin } from './sparkle.js';

const QUESTIONS = 'conversation_starters';
const POSITIONS = 'premise_deck';
const PREFERENCE = 'steve-opening-setup';

export class StarterControls {
  constructor(document, { changeActivity, ask }) {
    this.document = document;
    this.changeActivity = changeActivity;
    this.ask = ask;
    const get = id => document.getElementById(id);
    this.get = get;
    this.format = get('starter-format');
    this.order = get('draw-order');
    this.draw = get('starter-draw');
    this.chatDraw = get('chat-starter-draw');
    this.repeat = get('starter-repeat');
    this.reset = get('starter-reset');
    this.inputs = new Map();
    this.topics = [];
    try { this.preference = JSON.parse(document.defaultView?.localStorage.getItem(PREFERENCE) || 'null'); } catch { /* Session preferences still work. */ }
    this.selected = new Set();

    this.format.addEventListener('change', () => this.changed());
    this.order.addEventListener('change', () => this.changed());
    this.draw.addEventListener('click', () => this.drawNext(this.draw));
    this.chatDraw?.addEventListener('click', () => this.drawNext(this.chatDraw));
    this.repeat.addEventListener('click', () => {
      if (!this.repeat.disabled) return this.ask(this.activity.activity_context_id);
    });
    this.reset.addEventListener('click', () => {
      if (!this.reset.disabled) return this.changeActivity(this.startCommand(false));
    });
    get('starter-all-topics').addEventListener('click', () => this.select(this.topics.map(topic => topic.id)));
    get('starter-clear-topics').addEventListener('click', () => this.select([]));
    get('challenge-form').addEventListener('submit', async event => {
      event.preventDefault();
      const input = get('challenge-input');
      const text = input.value.trim();
      if (text && !this.busy && await this.changeActivity({ action: 'challenge', payload: { text } })) input.value = '';
    });
  }

  async drawNext(opener) {
    if (this.draw.disabled || this.drawing) return;
    this.drawing = true;
    try {
      const next = await this.changeActivity(this.matchesDeck() ? { action: 'draw' } : this.startCommand(true));
      if (next) {
        const card = this.get('starter-current');
        const target = sparkleOrigin(card) ? card : opener || this.chatDraw;
        const point = sparkleOrigin(target);
        if (point) {
          const topic = next.context?.data?.topic_id || '';
          const hue = [...topic].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 306);
          target.style.setProperty('--draw-hue', String(hue));
          sparkleMotion(target, 'starter-card-flip');
          burst(point.x, point.y, { count: 14, speed: 110, colors: ['hsl(' + hue + ' 85% 74%)', '#ffe6a0', '#fff3ff'] });
        }
        await this.ask(next.activity_context_id);
      }
    } finally {
      this.drawing = false;
    }
  }

  startCommand(draw) {
    const activity_id = this.format.value;
    const payload = activity_id === POSITIONS
      ? { order: this.order.value, draw }
      : { topic_ids: [...this.selected], draw };
    return { activity_id, payload };
  }

  matchesDeck() {
    if (this.activity?.activity_id !== this.format.value) return false;
    if (this.format.value === POSITIONS) return this.data?.draw_order === this.order.value;
    const ids = this.data?.topic_ids || [];
    return ids.length === this.selected.size && ids.every(id => this.selected.has(id));
  }

  changed() {
    const preference = { format: this.format.value, order: this.order.value, topics: [...this.selected] };
    try { this.document.defaultView?.localStorage.setItem(PREFERENCE, JSON.stringify(preference)); } catch { /* Session preferences still work. */ }
    this.updateButtons();
  }

  select(ids) {
    this.selected = new Set(ids);
    for (const [id, checkbox] of this.inputs) checkbox.checked = this.selected.has(id);
    this.changed();
  }

  setTopics(options, selected) {
    this.topics = options.topics;
    const root = this.get('starter-topics');
    root.innerHTML = '';
    this.inputs.clear();
    for (const topic of options.topics) {
      const label = this.document.createElement('label');
      label.className = 'starter-topic-option';
      label.title = topic.description;
      const input = this.document.createElement('input');
      input.type = 'checkbox';
      input.checked = selected.includes(topic.id);
      input.addEventListener('change', () => {
        if (input.checked) this.selected.add(topic.id);
        else this.selected.delete(topic.id);
        this.changed();
      });
      this.inputs.set(topic.id, input);
      label.append(input, this.document.createTextNode(topic.label));
      root.append(label);
    }
    this.selected = new Set(selected.filter(id => this.inputs.has(id)));
  }

  setBusy(busy) {
    this.busy = busy;
    this.updateButtons();
  }

  updateButtons() {
    const get = this.get;
    const positions = this.format.value === POSITIONS;
    const matches = this.matchesDeck();
    const total = this.topics.reduce((sum, topic) => sum + (this.selected.has(topic.id) ? topic.count : 0), 0);
    get('starter-topic-panel').hidden = positions;
    get('draw-order-options').hidden = !positions;
    get('starter-topic-count').textContent = this.loaded ? this.selected.size + ' selected · ' + total + ' questions' : '';
    // Nothing until the deck has loaded, so the sidebar never flashes "0 topics".
    get('starter-configuration').textContent = !this.loaded ? '' : positions
      ? 'Defend a position · ' + (this.order.value === 'shuffle' ? 'Shuffle' : 'Test order')
      : 'Ask a question · ' + this.selected.size + (this.selected.size === 1 ? ' topic' : ' topics');
    this.draw.textContent = matches && this.card ? 'Draw next' : 'Draw';
    this.draw.disabled = !this.loaded || this.busy || (!positions && (!total || (matches && this.data?.remaining_count === 0)));
    if (this.chatDraw) {
      // Chat can always draw: the next card of the running starter, or the first card of the deck set up in Starters.
      this.chatDraw.textContent = this.data ? this.draw.textContent : 'Draw a starter';
      this.chatDraw.disabled = this.draw.disabled;
      this.chatDraw.hidden = !this.loaded;
    }
    this.repeat.hidden = !this.card;
    this.repeat.disabled = this.busy || !this.card;
    this.reset.disabled = this.busy || (!positions && !total);
    get('starter-controls').hidden = !this.data;
    get('challenge-form').hidden = this.activity?.activity_id !== POSITIONS || !this.card;
    get('challenge-input').disabled = this.busy;
    get('manage-premises').disabled = !this.loaded;
  }

  render(brain) {
    const activity = brain.activity;
    this.activity = activity;
    this.data = [QUESTIONS, POSITIONS].includes(activity?.activity_id) ? activity.context.data : null;
    this.card = this.data?.question || this.data?.premise || this.data?.prompt;
    const questionDeck = brain.activities?.find(def => def.id === QUESTIONS);
    const options = questionDeck?.topicOptions;
    if (!this.loaded && options) {
      this.loaded = true;
      // The card game moved to the Imagination tab's Daydream deck (2026-12-09); an old Card round preference falls back.
      this.format.value = [QUESTIONS, POSITIONS].includes(this.preference?.format) ? this.preference.format
        : activity?.activity_id === POSITIONS ? POSITIONS : QUESTIONS;
      this.order.value = this.preference?.order === 'shuffle' || (!this.preference && this.data?.draw_order === 'shuffle') ? 'shuffle' : 'test';
      const selected = Array.isArray(this.preference?.topics) ? this.preference.topics : this.data?.topic_ids ?? options.defaults;
      this.setTopics(options, selected);
      this.revision = options.revision;
    } else if (options && this.revision !== options.revision) {
      this.setTopics(options, [...this.selected]);
      this.revision = options.revision;
    }

    const get = this.get;
    get('starter-current').hidden = !this.card;
    get('starter-topic').textContent = this.data?.topic_label ? 'Last draw · ' + this.data.topic_label : 'Last draw';
    get('starter-progress').textContent = this.data?.deck_size ? this.data.draw_number + ' of ' + this.data.deck_size + ' drawn' : '';
    const question = get('starter-question');
    question.textContent = this.data?.premise || '';
    question.hidden = !this.data?.premise;
    get('activity-challenge').textContent = this.data?.challenge || '';
    get('activity-challenge').hidden = !this.data?.challenge;

    const draws = brain.starterDraws || [];
    get('starter-history-panel').hidden = !draws.length;
    if (draws !== this.draws) {
      this.draws = draws;
      const history = get('starter-history');
      history.innerHTML = '';
      for (const card of draws) {
        const item = this.document.createElement('li');
        item.value = card.draw_number;
        item.textContent = card.topic_label + ' · ' + card.question;
        history.append(item);
      }
    }
    this.updateButtons();
  }
}
