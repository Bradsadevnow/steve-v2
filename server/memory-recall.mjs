import { AFFECT_BASELINE, EMOTION_KEYS, feelingOf } from './affect.mjs';
import { admitFact, estimateTokens, getDb, hasVectorSearch, listActiveFacts, memoryEvidence, memoryMoods, normalizedMemory } from './memory.mjs';
import { EMBEDDING_VERSION, embedMemoryText } from './memory-embeddings.mjs';
import { currentReactionId } from './reactions.mjs';

const STOP_WORDS = new Set('and are but can could did does for from had has have here how its just let like more most now one our out really say see she should something steve tell than that the their them then there these they this those too under use user want was were what when where which who why will with would you your'.split(' '));
// Filler that says nothing about a topic: one of these shared with a memory used to count as a topic match,
// so "help me word an email" recalled an exoskeleton memory through "about" and "help" (recall probe, 2026-12-08).
// Includes the verbs memories are written with (loves, thinks, wants) and chat filler (lol, vibe).
const FILLER_WORDS = 'about again also any been being because before between both even ever especially favorite get got going gonna good great hard help him himself his including into kind know lmao lol lot made make much need not only over rather some still stuff thing things think thinks through today very vibe way while without yeah yes big wants wanted loves loved likes liked prefers preferred enjoys enjoyed finds found values after back kept keep gets getting never always asks asked'.split(' ');
for (const word of FILLER_WORDS) STOP_WORDS.add(word);

/** The words of a text that can count as a topic match. */
export function terms(text) {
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

function parseAffectSnapshot(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function describeMemory(row, traceQuery, recent) {
  const evidence = traceQuery.all(row.source_turn_ids || '[]');
  const usable = evidence.filter(source => !['binned', 'interrupted'].includes(source.clear_disposition));
  const sourceTraces = [...new Map(usable.filter(source => source.trace_id).map(source => [source.trace_id, source])).values()];
  const cleanTags = sourceTraces.flatMap(source => [source.primary_reaction, source.secondary_reaction]).filter(Boolean).map(currentReactionId);
  const keywords = sourceTraces.flatMap(source => JSON.parse(source.search_keywords || '[]'));
  const last = recent.get(row.id);
  return {
    ...row, about: row.provenance === 'steve_self' ? 'steve' : 'user', reactions: [...new Set(cleanTags)], keywords: [...new Set(keywords)], date: usable.at(-1)?.created_at || row.created_at,
    affect: parseAffectSnapshot(row.affect_json),
    // Every mood stamp, strongest first: more than one after a merge.
    moods: memoryMoods(row),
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

let indexing = null;

/** Index active memories that have no embedding yet. A call while indexing waits for that run. */
export function refreshMemoryIndex() {
  if (!hasVectorSearch()) return Promise.resolve();
  indexing ??= indexMissing().finally(() => { indexing = null; });
  return indexing;
}

async function indexMissing() {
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
}

export async function prepareMemoryQuery(queryText) {
  if (!hasVectorSearch() || !getDb().prepare(`SELECT 1 FROM memory_vectors v JOIN ltm_facts f ON f.id = v.memory_id
      WHERE f.generation = 2 AND f.status = 'active' AND v.model = ? LIMIT 1`).get(EMBEDDING_VERSION)) return null;
  return embedMemoryText(queryText.slice(0, 1200));
}

// Recall is one search, tinted by mood, then a short hop along approved links:
// - Every memory is scored on topic alone: shared words, the appraisal's search phrases, and meaning.
//   Only memories with some topic match can come back. Mood never brings up an unrelated memory.
// - Steve's mood then tints that score. A memory saved in a mood that leans the same way as his
//   mood now (same emotions above or below resting) scores higher. The tint scales with how far he
//   is from resting: calm, topic decides; strongly moved, a matching memory can count up to double.
// - A memory saved in a big feeling sticks a little better (up to +15%).
// - Up to 8 come back by score, then up to 2 joined by an approved link to one already picked.
// Recalled text goes into this one reply's prompt only. Nothing recalled is saved again.
export const RECALL_SLOTS = { topic: 8, linked: 2 };
// At full intensity, a perfect mood match multiplies a memory's topic score by 1 + MOOD_TILT.
export const MOOD_TILT = 1;
// How far from resting counts as fully moved (straight-line distance across the six emotions).
const STRONG_MOOD = 0.5;
const SALIENCE_BONUS = 0.15;
const LINK_ORDER = { explains: 0, context_for: 1, related: 2 };
// How the linked memory relates to the one that came up, depending on which end of the link it is.
const LINK_PHRASE = {
  explains: ['explains', 'is explained by'],
  context_for: ['gives context for', 'has context from'],
  related: ['is related to', 'is related to'],
};
const clip = (text, length = 90) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);
export const RECALL_TOKEN_BUDGET = 2500;
const MEANING_THRESHOLD = 0.42;

/** A mood as its lean away from resting, one number per emotion. Null when there is no usable mood. */
function moodLean(state) {
  if (!state || typeof state !== 'object') return null;
  const lean = EMOTION_KEYS.map(key => Number(state[key]) - AFFECT_BASELINE[key]);
  return lean.every(Number.isFinite) ? lean : null;
}
const size = lean => Math.hypot(...lean);

/**
 * How Steve's mood right now tints recall: how moved he is (0 resting, 1 strongly) and the tilt
 * that gives a perfectly matching memory.
 */
export function moodTint(currentAffect) {
  const lean = moodLean(currentAffect);
  const intensity = lean ? Math.min(1, size(lean) / STRONG_MOOD) : 0;
  return { lean, intensity: Number(intensity.toFixed(2)), tilt: Number((MOOD_TILT * intensity).toFixed(2)) };
}

/** 1 when a memory's mood leans exactly the way Steve's does now, 0 when it leans another way or not at all. */
export function moodMatch(currentLean, memoryAffect) {
  const memoryLean = moodLean(memoryAffect);
  if (!currentLean || !memoryLean) return 0;
  const lengths = size(currentLean) * size(memoryLean);
  if (lengths < 1e-6) return 0;
  const cosine = currentLean.reduce((sum, value, index) => sum + value * memoryLean[index], 0) / lengths;
  return Math.max(0, Math.min(1, cosine));
}

/** The best match among a memory's mood stamps (one usually; one per original after a merge). */
export function bestMoodMatch(currentLean, memory) {
  const stamps = memory?.moods?.length ? memory.moods : [memory?.affect];
  return Math.max(0, ...stamps.map(stamp => moodMatch(currentLean, stamp)));
}

export function searchMemories(queryText, appraisal, vector = null, currentAffect = null) {
  const query = terms(queryText);
  // The appraisal's search phrases and its short read of the situation both point at the topic.
  const keywords = terms([...(appraisal?.keywords || []), appraisal?.situation || ''].join(' '));
  // Only Brad's words and the search phrases can bring a memory up. The situation is a description ("Brad asks
  // Steve to remember…"), so its words add to a memory's score but never make a match alone (recall probe,
  // 2026-12-09: "asks", "remember", "trying" brought in unrelated memories).
  const searchPhrases = terms((appraisal?.keywords || []).join(' '));
  const distances = vector && hasVectorSearch() ? new Map(getDb().prepare(`SELECT v.memory_id,
      vec_distance_cosine(v.embedding, ?) AS distance FROM memory_vectors v
      JOIN ltm_facts f ON f.id = v.memory_id WHERE f.generation = 2 AND f.status = 'active' AND v.model = ?`)
    .all(vector, EMBEDDING_VERSION).map(row => [row.memory_id, row.distance])) : new Map();
  const tint = moodTint(currentAffect);
  const candidates = [];
  const eligible = new Map();
  for (const memory of listMemoryLibrary()) {
    if (!memory.recallEligible) continue;
    eligible.set(memory.id, memory);
    const words = [...terms(memoryText(memory))];
    const matchedWords = [...new Set(words.filter(word => query.has(word) || keywords.has(word)))];
    const matches = words.filter(word => query.has(word)).length;
    const keywordMatches = words.filter(word => keywords.has(word)).length;
    const topicWord = words.some(word => query.has(word) || searchPhrases.has(word));
    const distance = distances.get(memory.id);
    const similarity = Number.isFinite(distance) ? Math.max(0, 1 - distance) : null;
    if (!(topicWord || similarity >= MEANING_THRESHOLD)) continue;
    const relevance = Math.min(matches, 5) + Math.min(keywordMatches, 4) * 1.25 + (similarity || 0) * 3;
    // A merged memory matches by whichever of its mood stamps leans most like Steve's mood now.
    const match = bestMoodMatch(tint.lean, memory);
    const memoryLean = moodLean(memory.affect);
    const salience = memoryLean ? Math.min(1, size(memoryLean) / STRONG_MOOD) : 0;
    const score = relevance * (1 + tint.tilt * match) * (1 + SALIENCE_BONUS * salience) - memory.recentlyUsed * 1.25;
    candidates.push({ memory, matches, keywordMatches, similarity, matchedWords, relevance, moodMatch: match, score });
  }
  candidates.sort((a, b) => b.score - a.score || b.memory.date.localeCompare(a.memory.date) || b.memory.id - a.memory.id);

  const included = new Set();
  const sourceTurns = new Set();
  const texts = new Set();
  const blocked = new Map();
  let remainingTokens = RECALL_TOKEN_BUDGET;
  function pick() {
    const picked = [];
    // Prefer memories from different conversations first, then fill any open slots.
    for (const preferVariety of [true, false]) {
      for (const item of candidates) {
        if (picked.length >= RECALL_SLOTS.topic) break;
        const { memory } = item;
        if (included.has(memory.id)) continue;
        if (preferVariety && memory.sources.some(turn => sourceTurns.has(turn.id))) continue;
        const text = normalizedMemory(memory.fact);
        const tokens = estimateTokens(memory.fact) + 24;
        if (texts.has(text)) { blocked.set(memory.id, 'duplicate'); continue; }
        if (tokens > remainingTokens) { blocked.set(memory.id, 'budget'); continue; }
        picked.push({ ...item, bucket: 'topic' });
        remainingTokens -= tokens;
        included.add(memory.id);
        texts.add(text);
        for (const turn of memory.sources) sourceTurns.add(turn.id);
      }
    }
    // Variety can pick out of score order; send them best first.
    return picked.sort((a, b) => b.score - a.score);
  }

  /** Memories one approved link away from those already picked, best-picked anchors first. */
  function pickLinked(anchors) {
    const links = getDb().prepare("SELECT from_id, to_id, relation FROM memory_links WHERE status = 'approved'").all();
    const picked = [];
    for (const anchor of anchors) {
      const touching = links.filter(link => link.from_id === anchor.memory.id || link.to_id === anchor.memory.id)
        .sort((a, b) => LINK_ORDER[a.relation] - LINK_ORDER[b.relation]);
      for (const link of touching) {
        if (picked.length >= RECALL_SLOTS.linked) return picked;
        const outward = link.from_id !== anchor.memory.id;
        const memory = eligible.get(outward ? link.from_id : link.to_id);
        if (!memory || included.has(memory.id)) continue;
        const text = normalizedMemory(memory.fact);
        const tokens = estimateTokens(memory.fact) + 40;
        if (texts.has(text)) { blocked.set(memory.id, 'duplicate'); continue; }
        if (tokens > remainingTokens) { blocked.set(memory.id, 'budget'); continue; }
        const linkNote = `${LINK_PHRASE[link.relation][outward ? 0 : 1]} “${clip(anchor.memory.fact.replace(/[.!?]+$/u, ''))}”`;
        picked.push({ memory, matches: 0, keywordMatches: 0, similarity: null, matchedWords: [], relevance: 0,
          moodMatch: bestMoodMatch(tint.lean, memory), score: 0,
          bucket: 'linked', via: { id: anchor.memory.id, relation: link.relation }, linkNote });
        remainingTokens -= tokens;
        included.add(memory.id);
        texts.add(text);
      }
    }
    return picked;
  }

  const found = pick();
  const selected = [...found, ...pickLinked(found)];
  const round = (value, digits = 2) => Number(value.toFixed(digits));
  const explain = ({ memory, matches, keywordMatches, similarity, matchedWords, relevance, moodMatch: match, score, via, linkNote }) => ({
    id: memory.id, kind: memory.kind, matches, keywordMatches, matchedWords: matchedWords.slice(0, 8),
    similarity: similarity === null ? null : round(similarity, 3), relevance: round(relevance), moodMatch: round(match),
    score: round(score), reactions: memory.reactions, recentlyUsed: memory.recentlyUsed > 0,
    ...(feelingOf(memory.affect) ? { feeling: feelingOf(memory.affect) } : {}), ...(via ? { via, linkNote } : {}),
  });
  const skipped = candidates.filter(item => !included.has(item.memory.id)).slice(0, 6).map(item => ({
    ...explain(item), injected: false, reason: blocked.get(item.memory.id) || 'slots',
  }));
  return {
    candidates: candidates.length,
    memories: selected.map(item => ({ ...item.memory, recallBucket: item.bucket,
      ...(feelingOf(item.memory.affect) ? { feeling: feelingOf(item.memory.affect) } : {}),
      ...(item.linkNote ? { linkNote: item.linkNote } : {}) })),
    strategy: distances.size ? 'hybrid' : 'keywords',
    mood: { intensity: tint.intensity, tilt: tint.tilt, ...(feelingOf(currentAffect) ? { feeling: feelingOf(currentAffect) } : {}) },
    details: selected.map(item => ({ ...explain(item), bucket: item.bucket, injected: true })),
    skipped,
  };
}
