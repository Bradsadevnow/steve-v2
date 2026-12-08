import crypto from 'node:crypto';
import { BLACK_CARDS, UW_BLACK_CARDS, UW_WHITE_CARDS, WHITE_CARDS } from './card-round-deck.mjs';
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

function blackPoolFor(pack = 'all') {
  if (pack === 'uw') return UW_BLACK_CARDS;
  if (pack === 'standard') return BLACK_CARDS;
  return [...BLACK_CARDS, ...UW_BLACK_CARDS];
}

function whitePoolFor(pack = 'all') {
  if (pack === 'uw') return UW_WHITE_CARDS;
  if (pack === 'standard') return WHITE_CARDS;
  return [...WHITE_CARDS, ...UW_WHITE_CARDS];
}

function dealWhiteHand(count = 4, pack = 'all', exclude = []) {
  const blocked = new Set(exclude);
  const pool = whitePoolFor(pack).filter(c => !blocked.has(c.text));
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
    const pack = ['all', 'uw', 'standard'].includes(payload?.pack) ? payload.pack : 'all';
    const setup = {
      context: {
        summary: 'Ready for a Card Round.',
        objective: 'Fill in the blank with the funniest card from your hand—or riff a better one—and sell the bit.',
        rules: [],
        data: {
          pack,
          round: 0,
          scores: { user: 0, steve: 0 },
          player_hand: dealWhiteHand(6, pack),
          remaining_count: blackPoolFor(pack).length,
        },
      },
      state: {
        pack,
        round: 0,
        scores: { user: 0, steve: 0 },
        remaining: blackPoolFor(pack).map((_, i) => i),
      },
    };
    return payload?.draw === true ? cardRound.actions.draw.apply({ ...setup, payload }) : setup;
  },
  actions: {
    draw: {
      label: 'Draw card round',
      apply: ({ context, state, payload }) => {
        const pack = ['all', 'uw', 'standard'].includes(payload?.pack) ? payload.pack : (state.pack || 'all');
        const deck = blackPoolFor(pack);
        let remaining = Array.isArray(state.remaining) && state.remaining.length && pack === (state.pack || 'all')
          ? state.remaining
          : deck.map((_, i) => i);
        const pick = crypto.randomInt(remaining.length);
        const card = deck[remaining[pick]];
        const hand = dealWhiteHand(4, pack);
        const playerHand = dealWhiteHand(6, pack, hand);
        const whiteArt = Object.fromEntries(whitePoolFor(pack).filter(c => c.art).map(c => [c.text, c.art]));
        const nextRemaining = remaining.filter((_, i) => i !== pick);
        const round = (state.round || 0) + 1;
        const scores = state.scores || { user: 0, steve: 0 };
        return {
          context: {
            summary: `${card.text}\nHand: ${hand.join(' | ')}`,
            objective: 'Deliver the funniest fill-in from your dealt hand (or riff a sharper one), then react to whatever the player throws back.',
            rules: [
              'Pick one of your dealt white cards or invent a punchier answer in character—never explain the rules, just land the joke.',
              'Keep it snappy, conversational, and reactive to whatever they throw back next.',
            ],
            data: {
              pack,
              round,
              scores,
              prompt_id: card.id,
              prompt: card.text,
              prompt_art: card.art || null,
              hand,
              player_hand: playerHand,
              white_art: whiteArt,
              played: null,
              winner: null,
              remaining_count: nextRemaining.length,
            },
          },
          state: { ...state, pack, round, scores, remaining: nextRemaining },
        };
      },
    },
    redraw: {
      label: 'Redraw player hand',
      apply: ({ context, state }) => {
        const pack = state.pack || context.data?.pack || 'all';
        const playerHand = dealWhiteHand(6, pack, context.data?.hand || []);
        return {
          context: { ...context, data: { ...context.data, player_hand: playerHand } },
          state,
        };
      },
    },
    play_card: {
      label: 'Play white card',
      apply: ({ context, state, payload }) => {
        const text = String(payload?.text || '').trim().slice(0, 280);
        if (!text) throw new Error('Choose or write a white card to play.');
        if (!context.data?.prompt_id) throw new Error('Draw a Black card first.');
        const pack = state.pack || context.data?.pack || 'all';
        const currentHand = Array.isArray(context.data.player_hand) ? context.data.player_hand : [];
        const remainingHand = currentHand.filter(c => c !== text);
        const replacement = dealWhiteHand(Math.max(0, 6 - remainingHand.length), pack, [...remainingHand, ...(context.data.hand || [])]);
        const nextHand = [...remainingHand, ...replacement];
        return {
          context: {
            ...context,
            data: {
              ...context.data,
              player_hand: nextHand,
              played: { user: text },
            },
          },
          state,
        };
      },
    },
    judge: {
      label: 'Award round point',
      apply: ({ context, state, payload }) => {
        const winner = payload?.winner === 'steve' ? 'steve' : 'user';
        const prev = state.scores || context.data?.scores || { user: 0, steve: 0 };
        const scores = { user: prev.user + (winner === 'user' ? 1 : 0), steve: prev.steve + (winner === 'steve' ? 1 : 0) };
        return {
          context: { ...context, data: { ...context.data, scores, winner } },
          state: { ...state, scores },
        };
      },
    },
    clear_stage: {
      label: 'Clear card from stage',
      apply: ({ context, state }) => ({
        context: { ...context, data: { ...context.data, played: null, winner: null } },
        state,
      }),
    },
  },
};
registerActivity(cardRound);
