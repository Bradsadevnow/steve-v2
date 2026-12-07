import crypto from 'node:crypto';
import { BLACK_CARDS, WHITE_CARDS } from './card-round-deck.mjs';
import { getDefaultPremiseCards, getPremiseDeckConfig, premiseId } from './premise-deck.mjs';
import { starterDeck } from './starter-deck.mjs';

const registry = new Map();
export function registerActivity(definition) {
  if (!/^[a-z][a-z0-9_]*$/.test(definition.id) || registry.has(definition.id)) throw new Error('Invalid or duplicate activity ID.');
  if (typeof definition.start !== 'function' || !Number.isInteger(definition.version)) throw new Error('Activity needs a version and start function.');
  registry.set(definition.id, definition);
}
export function getActivityDefinition(id) {
  const definition = registry.get(id);
  if (!definition) throw new Error(`Unknown activity: ${id}`);
  return definition;
}
export function isStarterActivity(id) {
  return registry.get(id)?.starterOnly === true;
}
export function listActivities() {
  return [...registry.values()].map(d => ({
    id: d.id, label: d.label, version: d.version,
    canOpen: typeof d.openingPrompt === 'function',
    ...(d.topicOptions ? { topicOptions: d.topicOptions() } : {}),
    actions: Object.entries(d.actions || {}).map(([id, a]) => ({ id, label: a.label, input: a.input || null })),
  }));
}

registerActivity({
  id: 'open_conversation', label: 'Open Conversation', version: 1,
  start: () => ({ context: { summary: 'Open conversation with Steve.', objective: 'Respond naturally to the conversation.', rules: [], data: {} }, state: {} }),
});

registerActivity({ ...starterDeck, starterOnly: true });

const positionDeck = {
  id: 'premise_deck', label: 'Defend a Position', version: 6, starterOnly: true,
  openingPrompt: (context) => context.data?.premise_id
    ? 'Open the conversation by defending the current premise all-out. Pitch it like a shameless, slightly greasy founder closing a deal on the best idea on earth—hype the upside, get petty about the details, and use casual spoken English with zero stiff nerd or corporate words.'
    : null,
  start: ({ payload }) => {
    const order = payload?.order === 'shuffle' ? 'shuffle' : 'test';
    const { revision, cards } = getPremiseDeckConfig();
    const deck = cards.filter(card => card.enabled).map(({ id, text }) => ({ id, text }));
    const deckSetup = {
      context: {
        summary: 'Ready for a premise.', objective: 'Sell whatever premise is drawn with total conviction.',
        rules: [],
        data: { draw_order: order, deck_revision: revision },
      },
      state: { order, revision, deck, remaining: [], cycle: 0 },
    };
    return payload?.draw === true ? positionDeck.actions.draw.apply(deckSetup) : deckSetup;
  },
  actions: {
    draw: { label: 'Draw premise', apply: ({ state }) => {
      // Older deck runs stored indices into the seed deck. Convert them once
      // without applying any edits saved for subsequent runs.
      const deck = state.deck || getDefaultPremiseCards();
      const order = state.order || 'shuffle';
      const revision = state.revision || 0;
      let remaining = state.remaining || [];
      if (!state.deck) {
        remaining = remaining.map(index => deck.findIndex(card => card.id === premiseId(index))).filter(index => index >= 0);
      }
      let cycle = state.cycle || 0;
      if (!remaining.length) {
        remaining = deck.map((_, index) => index);
        cycle++;
      }
      if (!remaining.length) throw new Error('The Premise Deck has no cards.');
      const pick = order === 'test' ? 0 : crypto.randomInt(remaining.length);
      const card = deck[remaining[pick]];
      return { context: {
        summary: card.text, objective: 'Sell this premise with total conviction. Make the other person feel crazy for doubting it.',
        rules: [
          'Commit 100% to your side like a shameless hype-man or greasy founder pitching a killer product. Never wink or treat it like a silly hypothetical.',
          'Take up to a full, punchy paragraph when making your pitch or firing back. Sell the vision hard with concrete, petty, everyday reasons why you are right—casual spoken English only, zero nerd jargon or stiff phrasing.',
          'Take what the other person just added as true in the scene, spin it into proof your idea is even better, and double down.',
          'This is a live bit—assigned positions and invented claims stay inside the scene and are not real personal beliefs or lasting facts.',
        ], data: { premise_id: card.id, premise: card.text, cycle, draw_order: order, deck_revision: revision },
      }, state: { order, revision, deck, remaining: remaining.filter((_, i) => i !== pick), cycle } };
    } },
    challenge: { label: 'Introduce challenge', input: 'Challenge', apply: ({ context, state, payload }) => {
      if (!context.data?.premise_id) throw new Error('Draw a premise before introducing a challenge.');
      const challenge = String(payload?.text || '').trim();
      if (!challenge || challenge.length > 2000) throw new Error('Enter a challenge of 1–2000 characters.');
      return { context: { ...context, data: { ...context.data, challenge } }, state };
    } },
  },
};
registerActivity(positionDeck);

function dealWhiteHand(count = 4) {
  const pool = WHITE_CARDS.slice();
  const hand = [];
  while (hand.length < count && pool.length) {
    const idx = crypto.randomInt(pool.length);
    hand.push(pool.splice(idx, 1)[0].text);
  }
  return hand;
}

const cardRound = {
  id: 'card_round',
  label: 'Card Round',
  version: 1,
  starterOnly: true,
  openingPrompt: (context) => context.data?.prompt_id
    ? `New Card Round prompt: "${context.data.prompt}"\nYour dealt white cards:\n${(context.data.hand || []).map((c, i) => `${i + 1}. ${c}`).join('\n')}\nPlay the funniest card from your hand—or improvise a sharper answer of your own—and deliver the completed joke in your own voice, then dare them to top it.`
    : null,
  start: ({ payload }) => {
    const setup = {
      context: {
        summary: 'Ready for a Card Round.',
        objective: 'Fill in the blank with the funniest card from your hand—or riff a better one—and sell the bit.',
        rules: [],
        data: { remaining_count: BLACK_CARDS.length },
      },
      state: { remaining: BLACK_CARDS.map((_, i) => i) },
    };
    return payload?.draw === true ? cardRound.actions.draw.apply(setup) : setup;
  },
  actions: {
    draw: {
      label: 'Draw card round',
      apply: ({ state }) => {
        let remaining = Array.isArray(state.remaining) && state.remaining.length
          ? state.remaining
          : BLACK_CARDS.map((_, i) => i);
        const pick = crypto.randomInt(remaining.length);
        const card = BLACK_CARDS[remaining[pick]];
        const hand = dealWhiteHand(4);
        const nextRemaining = remaining.filter((_, i) => i !== pick);
        return {
          context: {
            summary: `${card.text}\nHand: ${hand.join(' | ')}`,
            objective: 'Deliver the funniest fill-in from your dealt hand (or riff a sharper one), then challenge the user to beat it.',
            rules: [
              'Pick one of your dealt white cards or invent a punchier answer in character—never explain the rules, just land the joke.',
              'Keep it snappy, conversational, and reactive to whatever they throw back next.',
            ],
            data: { prompt_id: card.id, prompt: card.text, hand, remaining_count: nextRemaining.length },
          },
          state: { remaining: nextRemaining },
        };
      },
    },
  },
};
registerActivity(cardRound);
