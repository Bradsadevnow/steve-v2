/** How one recalled memory scored: a glowing bar of the score's factors and the arithmetic behind it.
 * Shared by NerdStats turn cards and the turn drawer. Turns recorded before the breakdown existed show nothing. */

const fmt = value => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/u, ''));
const times = value => `×${fmt(value)}`;

// Why a memory that was in the top slots on relevance alone didn't come back.
export const DISPLACED_REASONS = {
  feelings: 'Pushed out by mood and feeling',
  repetition: 'Pushed out: recalled on a recent turn',
  variety: 'Made way for memories from other conversations',
  budget: 'Over the memory budget',
  duplicate: 'Same text as a memory already sent',
};

/** Movement between the relevance-only rank and the final rank, e.g. "↑3 from feelings". */
export function rankMove(item) {
  if (!item?.rawRank || !item?.rank) return null;
  const move = item.rawRank - item.rank;
  if (move > 0) return { text: `↑${move} from feelings`, dir: 'up' };
  if (move < 0) return { text: `↓${-move} after modifiers`, dir: 'down' };
  return { text: `#${item.rank} on relevance too`, dir: 'same' };
}

/** The breakdown element, or null for an older record without one. */
export function recallBreakdown(document, item) {
  const parts = item?.breakdown;
  if (!parts) return null;
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const wrap = el('div', null, 'recall-breakdown');

  // The bar: relevance as the base, then each factor's share of the final score (log scale, so ×2 and ×0.5 match).
  const factors = [
    ['relevance', 'Relevance', parts.relevance],
    ['mood', 'Mood', parts.mood],
    ['feeling', 'Feeling now', parts.feeling],
    ['salience', 'Salience', parts.salience],
    ['repetition', 'Repetition', parts.repetition],
  ];
  const bar = el('div', null, 'recall-breakdown-bar');
  bar.setAttribute('role', 'img');
  const weight = ([key, , value]) => (key === 'relevance' ? Math.max(1, value) : Math.abs(Math.log(Math.max(0.01, value))) * 6);
  const total = factors.reduce((sum, factor) => sum + weight(factor), 0) || 1;
  for (const factor of factors) {
    const [key, label, value] = factor;
    if (key !== 'relevance' && Math.abs(value - 1) < 0.005) continue;
    const segment = el('span', null, 'recall-breakdown-seg');
    segment.dataset.part = key;
    segment.dataset.down = String(key !== 'relevance' && value < 1);
    segment.style.flexGrow = String(weight(factor) / total);
    segment.title = `${label} ${key === 'relevance' ? fmt(value) : times(value)}`;
    bar.append(segment);
  }
  bar.setAttribute('aria-label', factors.map(([key, label, value]) => `${label} ${key === 'relevance' ? fmt(value) : times(value)}`).join(', '));
  wrap.append(bar);

  // The arithmetic: relevance → ×mood → ×feeling → ×salience → ×repetition = score.
  const sum = el('p', null, 'recall-breakdown-sum');
  sum.append(el('b', fmt(parts.relevance), 'recall-breakdown-num'), ' relevance');
  for (const [key, label, value] of factors.slice(1)) {
    if (Math.abs(value - 1) < 0.005) continue;
    const chip = el('span', ` → ${times(value)} ${label.toLowerCase()}`, 'recall-breakdown-factor');
    chip.dataset.part = key;
    chip.dataset.down = String(value < 1);
    sum.append(chip);
  }
  // Recorded numbers are rounded, so only a clear gap means the cap held them back.
  if (parts.mood * parts.feeling - parts.emotion > 0.02) sum.append(el('span', ` (capped at ${times(parts.emotion)})`, 'recall-breakdown-cap'));
  sum.append(' = ', el('b', fmt(parts.score), 'recall-breakdown-score'));
  wrap.append(sum);

  // Where the relevance came from: which words hit which part of the memory, plus meaning.
  const sources = [
    ...parts.words.map(word => `“${word.word}” ${word.parts.join(' + ')} ${word.points}`),
    parts.meaningPoints > 0 ? `meaning ${fmt(parts.meaningPoints)}` : null,
  ].filter(Boolean);
  if (sources.length) wrap.append(el('p', sources.join(' · '), 'recall-breakdown-words'));
  const move = rankMove(item);
  if (move) {
    const tag = el('span', move.text, 'recall-breakdown-move');
    tag.dataset.dir = move.dir;
    wrap.append(tag);
  }
  return wrap;
}
