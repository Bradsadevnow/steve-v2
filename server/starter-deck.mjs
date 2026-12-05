import { randomInt, randomUUID } from 'node:crypto';
import { getDb } from './memory.mjs';
import bank from '../content/starters/questions.json' with { type: 'json' };
import steveBank from '../content/starters/steve-questions.json' with { type: 'json' };

const questions = new Map();
const defaultTopics = ['icebreakers', 'funny', 'governance', 'space', 'conspiracies'];
const topics = [{ source: 'ssp', ...bank }, { source: 'steve', ...steveBank }].flatMap(({ source, version, topics }) =>
  topics.map(({ id, label, description, questions: prompts }) => {
    prompts.forEach((text, index) => {
      const questionId = `${source}-${id}-${String(index + 1).padStart(3, '0')}`;
      questions.set(questionId, {
        question_id: questionId, question: text, topic_id: id, topic_label: label,
        question_source: source, bank_version: version,
      });
    });
    return { id, label, description };
  }));
const topicLabels = new Map(topics.map(topic => [topic.id, topic.label]));
const defaults = [...questions.values()].map(card => ({ id: card.question_id, text: card.question, topic_id: card.topic_id, enabled: true }));

export function getStarterDeckConfig() {
  const saved = getDb().prepare('SELECT revision, cards_json FROM starter_deck_config WHERE id = 1').get();
  return { revision: saved?.revision ?? 0, cards: saved ? JSON.parse(saved.cards_json) : defaults, topics };
}

export function saveStarterDeckConfig(revision, cards) {
  const current = getStarterDeckConfig();
  if (revision !== current.revision) return { ok: false, conflict: true, error: 'Questions changed in another window. Reload the editor.' };
  if (!Array.isArray(cards) || cards.length > 600) throw new Error('The question deck can contain up to 600 cards.');
  const ids = new Set(current.cards.map(card => card.id));
  const next = cards.map(card => {
    const text = typeof card?.text === 'string' ? card.text.trim() : '';
    if (!text || text.length > 500 || !topicLabels.has(card?.topic_id)) throw new Error('Give every question a topic and 1–500 characters.');
    if (card.id != null && !ids.delete(card.id)) throw new Error('A question ID was duplicated or could not be found.');
    return { id: card.id ?? `question-${randomUUID()}`, text, topic_id: card.topic_id, enabled: card.enabled !== false };
  });
  if (!next.some(card => card.enabled)) throw new Error('Keep at least one question available.');
  const nextRevision = current.revision + 1;
  getDb().prepare(`INSERT INTO starter_deck_config (id, revision, cards_json) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, cards_json = excluded.cards_json`).run(nextRevision, JSON.stringify(next));
  return { ok: true, revision: nextRevision, cards: next, topics };
}

function cardContext(card) {
  const seed = questions.get(card.id);
  return {
    question_id: card.id, question: card.text, topic_id: card.topic_id, topic_label: topicLabels.get(card.topic_id),
    question_source: seed?.question_source ?? 'custom', bank_version: seed?.bank_version ?? steveBank.version,
  };
}

const rules = [
  'The drawn question gives your conversation partner a place to start. Respond to what they actually say and build on a concrete detail. Ask one natural follow-up when it fits.',
  'If a question is hypothetical or the conversation is a bit, play along. Treat invented answers as possibilities or jokes. Only nominate a lasting fact when the person clearly states it about real life.',
  'When speaking for yourself, offer a perspective as Steve or join the hypothetical. Don’t make up memories or a real-life biography. The memories you actually have are fair game.',
];

function starterContext(state, card = null) {
  return {
    summary: card?.question || 'Choose topics and draw a question to start a conversation.',
    objective: 'Have a natural conversation about the current question. Let the conversation partner answer in their own words.',
    rules,
    data: {
      ...card,
      topic_ids: state.topicIds,
      deck_revision: state.revision ?? 0,
      deck_size: state.deckSize,
      remaining_count: state.remaining.length,
      draw_number: state.deckSize - state.remaining.length,
    },
  };
}

function draw(state) {
  if (!state.remaining.length) throw new Error('All questions have been drawn. Reset the deck to draw again.');
  const pick = randomInt(state.remaining.length);
  const item = state.remaining[pick];
  const card = typeof item === 'string' ? questions.get(item) : item;
  if (!card) throw new Error('This starter bank changed. Reset the deck to use the current bank.');
  const next = { ...state, remaining: state.remaining.filter((_, index) => index !== pick) };
  return { context: starterContext(next, card), state: next };
}

export const starterDeck = {
  id: 'conversation_starters', label: 'Conversation Starters', version: 2,
  topicOptions: () => {
    const { cards, revision } = getStarterDeckConfig();
    return { defaults: defaultTopics, revision, topics: topics.map(topic => ({
      ...topic, count: cards.filter(card => card.enabled && card.topic_id === topic.id).length,
    })) };
  },
  openingPrompt: context => context.data?.question_id
    ? 'Bring up the topic like Steve bringing it up himself. Open with one quick beat tied to the subject: a gut take, a small gripe, or a specific detail you can picture. Then ask one clear question in your own everyday words, keeping what the original is asking. Leave the answer to the other person. Speak directly to them and keep it to a line or two, or tie it to something you remember about them.'
    : null,
  start: ({ payload }) => {
    const selected = payload?.topic_ids ?? defaultTopics;
    if (!Array.isArray(selected) || selected.some(id => !topics.some(topic => topic.id === id))) {
      throw new Error('Choose valid question topics.');
    }
    const active = topics.filter(topic => selected.includes(topic.id));
    if (!active.length) throw new Error('Choose at least one question topic.');
    const { cards, revision } = getStarterDeckConfig();
    const topicIds = active.map(topic => topic.id);
    const remaining = cards.filter(card => card.enabled && topicIds.includes(card.topic_id)).map(cardContext);
    if (!remaining.length) throw new Error('No questions are available in the selected topics.');
    const state = { topicIds, deckSize: remaining.length, remaining, revision };
    return payload?.draw === true ? draw(state) : { context: starterContext(state), state };
  },
  actions: {
    draw: { label: 'Draw question', apply: ({ state }) => draw(state) },
  },
};
