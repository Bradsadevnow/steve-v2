import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { getDb } from './memory.mjs';

// The published card numbers stay stable even when the test order changes.
const featured = [42, 54, 46, 18, 37, 57, 61, 62, 64];
export const premiseId = (index) => `premise-${String(index + 1).padStart(3, '0')}`;

export function getDefaultPremiseCards() {
  const texts = JSON.parse(fs.readFileSync(new URL('../content/debate/premises.json', import.meta.url), 'utf8'));
  const cards = texts.map((text, index) => ({ id: premiseId(index), text, enabled: true }));
  const featuredIds = new Set(featured.map(number => premiseId(number - 1)));
  return [
    ...featured.flatMap(number => cards[number - 1] || []),
    ...cards.filter(card => !featuredIds.has(card.id)),
  ];
}

export function getPremiseDeckConfig() {
  const saved = getDb().prepare('SELECT revision, cards_json FROM premise_deck_config WHERE id = 1').get();
  const defaults = getDefaultPremiseCards();
  if (!saved) return { revision: 0, cards: defaults, deletedIds: [] };
  const stored = JSON.parse(saved.cards_json);
  const { cards, deletedIds = [] } = Array.isArray(stored) ? { cards: stored } : stored;
  const savedIds = new Set([...cards.map(card => card.id), ...deletedIds]);
  return { revision: saved.revision, deletedIds, cards: [...cards, ...defaults.filter(card => !savedIds.has(card.id))] };
}

export function savePremiseDeckConfig(revision, cards, deletedIds = []) {
  const current = getPremiseDeckConfig();
  if (revision !== current.revision) {
    return { ok: false, conflict: true, error: 'The deck changed in another window. Close and reopen the editor to load it.' };
  }
  if (!Array.isArray(cards) || cards.length > 300) throw new Error('The deck can contain up to 300 cards.');

  const knownIds = new Set(current.cards.map(card => card.id));
  if (!Array.isArray(deletedIds) || deletedIds.some(id => !knownIds.delete(id))) throw new Error('A deleted card could not be found.');
  const next = cards.map(card => {
    const text = typeof card?.text === 'string' ? card.text.trim() : '';
    if (!text || text.length > 500) throw new Error('Enter 1–500 characters for each card.');
    if (card.id != null && !knownIds.delete(card.id)) throw new Error('A card ID was duplicated or could not be found.');
    return { id: card.id ?? `custom-${randomUUID()}`, text, enabled: card.enabled !== false };
  });
  if (knownIds.size) throw new Error('Mark any removed cards for deletion.');
  if (!next.some(card => card.enabled)) throw new Error('Keep at least one card in the deck.');

  const nextRevision = current.revision + 1;
  getDb().prepare(`
    INSERT INTO premise_deck_config (id, revision, cards_json) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, cards_json = excluded.cards_json
  `).run(nextRevision, JSON.stringify({ cards: next, deletedIds: [...current.deletedIds, ...deletedIds] }));
  return { ok: true, revision: nextRevision, cards: next };
}
