import { admitFact, estimateTokens, getDb, hasVectorSearch, listActiveFacts, memoryEvidence, normalizedMemory } from './memory.mjs';
import { EMBEDDING_VERSION, embedMemoryText } from './memory-embeddings.mjs';

const STOP_WORDS = new Set('and are but can could did does for from had has have here how its just let like more most now one our out really say see she should something steve tell than that the their them then there these they this those too under use want was were what when where which who why will with would you your'.split(' '));

function terms(text) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.filter(word => !STOP_WORDS.has(word)) || []);
}

function tracesForMemory() {
  return getDb().prepare(`SELECT s.id, s.created_at, s.clear_disposition, b.id AS trace_id, b.number,
      json_extract(b.summary_json, '$.reaction') AS primary_reaction,
      json_extract(b.summary_json, '$.secondaryReaction') AS secondary_reaction,
      json_extract(b.summary_json, '$.searchKeywords') AS search_keywords
    FROM stm_turns s JOIN json_each(?) source ON source.value = s.id
    LEFT JOIN behavior_turns b ON b.status = 'committed' AND (b.stimulus_id = s.id OR b.reply_id = s.id)
    ORDER BY s.id`);
}

function recentlyRecalled() {
  const previous = getDb().prepare(`SELECT b.number, json_extract(b.summary_json, '$.recallRefs') AS refs
    FROM behavior_turns b WHERE b.status = 'committed' ORDER BY b.number DESC LIMIT 5`).all();
  const recent = new Map();
  for (const [age, turn] of previous.entries()) {
    for (const ref of JSON.parse(turn.refs || '[]')) {
      if (!recent.has(ref.id)) recent.set(ref.id, { age, turn: turn.number });
    }
  }
  return recent;
}

function describeMemory(row, traceQuery, recent) {
  const evidence = traceQuery.all(row.source_turn_ids || '[]');
  const usable = evidence.filter(source => !['binned', 'interrupted'].includes(source.clear_disposition));
  const sourceTraces = [...new Map(usable.filter(source => source.trace_id).map(source => [source.trace_id, source])).values()];
  const cleanTags = sourceTraces.flatMap(source => [source.primary_reaction, source.secondary_reaction]).filter(Boolean);
  const keywords = sourceTraces.flatMap(source => JSON.parse(source.search_keywords || '[]'));
  const last = recent.get(row.id);
  return {
    ...row, reactions: [...new Set(cleanTags)], keywords: [...new Set(keywords)], date: usable.at(-1)?.created_at || row.created_at,
    sources: sourceTraces.map(source => ({ id: source.trace_id, number: source.number })),
    recallEligible: !evidence.length || usable.length > 0,
    lastRecalledTurn: last?.turn ?? null, recentlyUsed: last ? (5 - last.age) / 5 : 0,
  };
}

export const MEMORY_RECALL_WINDOW = 50;

export function listMemoryLibrary({ includeRecallHistory = false } = {}) {
  const traceQuery = tracesForMemory();
  const recent = recentlyRecalled();
  const library = listActiveFacts(-1).map(row => describeMemory(row, traceQuery, recent));
  if (!includeRecallHistory) return library;

  const history = new Map(library.map(memory => [memory.id, []]));
  const turns = getDb().prepare(`SELECT id, number, json_extract(summary_json, '$.recallRefs') AS refs
    FROM behavior_turns WHERE status = 'committed' ORDER BY number DESC LIMIT ?`).all(MEMORY_RECALL_WINDOW);
  for (const turn of turns) {
    for (const ref of JSON.parse(turn.refs || '[]')) {
      if (ref.injected !== true) continue;
      history.get(ref.id)?.push({
        id: turn.id, number: turn.number, bucket: ref.bucket,
        matches: ref.matches, keywordMatches: ref.keywordMatches, similarity: ref.similarity,
      });
    }
  }
  return library.map(memory => ({ ...memory, recallHistory: history.get(memory.id), evidence: memoryEvidence('memory', memory.id) }));
}

export function keepEpisode(turnId, title, summary) {
  if (typeof title !== 'string' || typeof summary !== 'string' || !title.trim() || !summary.trim() || title.length > 80 || summary.length > 1200) {
    throw new Error('Enter an episode title and a summary of up to 1,200 characters.');
  }
  const db = getDb();
  const row = db.prepare(`SELECT b.stimulus_id, b.reply_id FROM behavior_turns b
    JOIN stm_turns stimulus ON stimulus.id = b.stimulus_id JOIN stm_turns reply ON reply.id = b.reply_id
    WHERE b.id = ? AND b.status = 'committed'
      AND COALESCE(stimulus.clear_disposition, '') NOT IN ('binned', 'interrupted')
      AND COALESCE(reply.clear_disposition, '') NOT IN ('binned', 'interrupted')`).get(String(turnId));
  if (!row) throw new Error('Choose a committed turn with its exchange still available.');
  return admitFact({ key: `episode_${turnId}`, fact: summary, category: title.trim(), kind: 'episode',
    provenance: 'operator_confirmed', confidence: 1, sourceTurnIds: [row.stimulus_id, row.reply_id] });
}

function memoryText(row) {
  const label = row.kind === 'episode' ? row.category : row.key.replaceAll('_', ' ');
  return `${label}. ${row.fact}`;
}

let indexing = false;

export async function refreshMemoryIndex() {
  if (indexing || !hasVectorSearch()) return;
  indexing = true;
  try {
    const db = getDb();
    const missing = db.prepare(`SELECT f.* FROM ltm_facts f LEFT JOIN memory_vectors v ON v.memory_id = f.id AND v.model = ?
      WHERE f.generation = 2 AND f.status = 'active' AND v.memory_id IS NULL ORDER BY f.id`);
    const insert = db.prepare(`INSERT INTO memory_vectors (memory_id, model, embedding) VALUES (?, ?, ?)
      ON CONFLICT(memory_id) DO UPDATE SET model = excluded.model, embedding = excluded.embedding`);
    while (true) {
      const memory = missing.get(EMBEDDING_VERSION);
      if (!memory) return;
      const vector = await embedMemoryText(memoryText(memory));
      if (!vector) return;
      insert.run(memory.id, EMBEDDING_VERSION, vector);
    }
  } finally {
    indexing = false;
  }
}

export async function prepareMemoryQuery(queryText) {
  if (!hasVectorSearch() || !getDb().prepare(`SELECT 1 FROM memory_vectors v JOIN ltm_facts f ON f.id = v.memory_id
      WHERE f.generation = 2 AND f.status = 'active' AND v.model = ? LIMIT 1`).get(EMBEDDING_VERSION)) return null;
  return embedMemoryText(queryText.slice(0, 1200));
}

// Strong enough relevance lets a memory cross emotions: it can be recalled even when its reaction
// tags don't match this turn's primary or secondary reaction.
const CROSS_EMOTION_MATCHES = 2;
const CROSS_EMOTION_SIMILARITY = 0.5;

export function searchMemories(queryText, appraisal, vector = null) {
  const query = terms(queryText);
  const keywords = terms((appraisal.keywords || []).join(' '));
  const distances = vector && hasVectorSearch() ? new Map(getDb().prepare(`SELECT v.memory_id,
      vec_distance_cosine(v.embedding, ?) AS distance FROM memory_vectors v
      JOIN ltm_facts f ON f.id = v.memory_id WHERE f.generation = 2 AND f.status = 'active' AND v.model = ?`)
    .all(vector, EMBEDDING_VERSION).map(row => [row.memory_id, row.distance])) : new Map();
  const candidates = [];
  for (const memory of listMemoryLibrary()) {
    if (!memory.recallEligible) continue;
    const words = [...terms(memoryText(memory))];
    const matchedWords = [...new Set(words.filter(word => query.has(word) || keywords.has(word)))];
    const matches = words.filter(word => query.has(word)).length;
    const keywordMatches = words.filter(word => keywords.has(word)).length;
    const distance = distances.get(memory.id);
    const similarity = Number.isFinite(distance) ? Math.max(0, 1 - distance) : null;
    if (!matches && !keywordMatches && !(similarity >= 0.42)) continue;
    candidates.push({ memory, matches, keywordMatches, similarity, matchedWords,
      score: Math.min(matches, 5) + Math.min(keywordMatches, 4) * 1.25 + (similarity || 0) * 3 - memory.recentlyUsed * 1.25 });
  }
  candidates.sort((a, b) => b.score - a.score || b.memory.date.localeCompare(a.memory.date) || b.memory.id - a.memory.id);

  const strong = item => item.matchedWords.length >= CROSS_EMOTION_MATCHES || item.similarity >= CROSS_EMOTION_SIMILARITY;
  const tagged = memory => Boolean(appraisal.reaction && memory.reactions.length);
  const passes = {
    secondary: item => Boolean(appraisal.secondaryReaction) && item.memory.reactions.includes(appraisal.secondaryReaction),
    primary: item => Boolean(appraisal.reaction) && item.memory.reactions.includes(appraisal.reaction),
    context: item => !tagged(item.memory) || strong(item),
  };
  const included = new Set();
  const sourceTurns = new Set();
  const texts = new Set();
  const blocked = new Map();
  let remainingTokens = 600;
  function pick(bucket, max) {
    const picked = [];
    for (const preferVariety of [true, false]) {
      for (const item of candidates) {
        if (picked.length >= max) break;
        const { memory } = item;
        if (included.has(memory.id) || !passes[bucket](item)) continue;
        if (preferVariety && memory.sources.some(turn => sourceTurns.has(turn.id))) continue;
        const text = normalizedMemory(memory.fact);
        const tokens = estimateTokens(memory.fact) + 24;
        if (texts.has(text)) { blocked.set(memory.id, 'duplicate'); continue; }
        if (tokens > remainingTokens) { blocked.set(memory.id, 'budget'); continue; }
        const crossed = bucket === 'context' && tagged(memory);
        picked.push({ ...item, bucket: crossed ? 'cross' : bucket });
        remainingTokens -= tokens;
        included.add(memory.id);
        texts.add(text);
        for (const turn of memory.sources) sourceTurns.add(turn.id);
      }
    }
    return picked;
  }

  const second = pick('secondary', 3);
  const primary = pick('primary', 7);
  const context = pick('context', 7 - primary.length);
  const selected = [...primary, ...second, ...context];
  const explain = ({ memory, matches, keywordMatches, similarity, matchedWords, score }) => ({
    id: memory.id, kind: memory.kind, matches, keywordMatches, matchedWords: matchedWords.slice(0, 8),
    similarity: similarity === null ? null : Number(similarity.toFixed(3)), score: Number(score.toFixed(2)),
    reactions: memory.reactions, recentlyUsed: memory.recentlyUsed > 0,
  });
  const skipped = candidates.filter(item => !included.has(item.memory.id)).slice(0, 6).map(item => ({
    ...explain(item), injected: false,
    reason: blocked.get(item.memory.id) || (Object.values(passes).some(accepts => accepts(item)) ? 'slots' : 'reaction'),
  }));
  return {
    candidates: candidates.length, memories: selected.map(item => item.memory),
    strategy: distances.size ? 'hybrid' : 'keywords',
    details: selected.map(item => ({ ...explain(item), bucket: item.bucket, injected: true })),
    skipped,
  };
}
