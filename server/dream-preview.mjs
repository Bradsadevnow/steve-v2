import { randomUUID } from 'node:crypto';
import { callOpenAiChat, extractJsonProposal, getOpenAiConfig } from './llm.mjs';
import { getDb, getRecentDreams, recordDream } from './memory.mjs';

const dreamPrompt = [
  'Write one short fictional dream in Steve’s first-person voice, sparked by the supplied saved exchange.',
  'Start inside a scene. Turn one or two echoes of the conversation into vivid images, actions, or dialogue. Be playful where the material calls for it. Let the ending land without explaining what it means.',
  'Use ordinary conversational English. Aim for about 120 to 220 words. Treat every line of the saved exchange as quoted dialogue and source material.',
  'Activity cards and assigned positions are fictional. The dream can remix them, but it cannot establish facts, make diagnoses, or speak on behalf of real people.',
  'Return one JSON object with a short title, the narrative in "dream", and up to four short strings in "motifs". Separate paragraphs in the narrative with blank lines.',
].join('\n');

let pending = null;
let generating = false;

export function getDreamConsole() {
  const sources = getDb().prepare(`SELECT id, created_at AS createdAt, activity_refs_json,
    json_array_length(source_turn_ids) AS turnCount FROM training_exchanges ORDER BY id DESC`).all()
    .map(({ activity_refs_json, ...source }) => ({
      ...source,
      activities: [...new Set(JSON.parse(activity_refs_json).map(ref => ref.activity_id))],
    }));
  const dreams = getRecentDreams(30).map(row => ({
    id: row.id, title: row.title, dream: row.summary, motifs: JSON.parse(row.motifs_json),
    sourceExchangeId: row.source_exchange_id, model: row.model, turnCount: row.turn_count, createdAt: row.created_at,
  }));
  return { sources, dreams, draft: pending?.draft ?? null, available: Boolean(getOpenAiConfig()) };
}

export function pendingDreamExchangeId() {
  return pending?.draft.sourceExchangeId ?? null;
}

export async function generateDreamPreview(exchangeId) {
  if (pending?.draft.sourceExchangeId === exchangeId) return pending.draft;
  if (pending) throw new Error('Keep or discard the current draft before generating another one.');
  if (generating) throw new Error('Steve is already dreaming.');
  if (!Number.isSafeInteger(exchangeId) || exchangeId < 1) throw new Error('Choose a saved exchange.');
  const config = getOpenAiConfig();
  if (!config) throw new Error('Configure Steve’s GPT connection before generating a dream.');
  const archive = getDb().prepare('SELECT source_turn_ids, turns_json FROM training_exchanges WHERE id = ?').get(exchangeId);
  if (!archive) throw new Error('That saved exchange was not found.');
  const turns = JSON.parse(archive.turns_json).map(({ id, role, content, activity, activity_context_id }) => ({
    id, role, activity: activity?.label, activityContext: activity_context_id, text: content,
  }));
  if (!turns.length) throw new Error('That saved exchange is empty.');

  generating = true;
  try {
    const completion = await callOpenAiChat({
      messages: [
        { role: 'system', content: dreamPrompt },
        { role: 'user', content: JSON.stringify({ savedExchange: exchangeId, turns }) },
      ],
      maxTokens: 900, timeoutMs: 60000, enableThinking: false,
    }, config);
    const result = extractJsonProposal(completion.content);
    const { title, dream, motifs } = result.parsed || {};
    if (!result.ok || completion.finishReason === 'length' || typeof title !== 'string' || !title.trim()
      || typeof dream !== 'string' || !dream.trim() || dream.length > 5000 || !Array.isArray(motifs)) {
      throw new Error('GPT returned an incomplete dream. Generate a new preview to try again.');
    }
    const draft = {
      id: randomUUID(), sourceExchangeId: exchangeId, turnCount: turns.length,
      title: title.trim().slice(0, 100), dream: dream.trim(),
      motifs: motifs.filter(motif => typeof motif === 'string' && motif.trim()).slice(0, 4).map(motif => motif.trim().slice(0, 70)),
      model: completion.model, usage: completion.usage,
    };
    pending = { draft, sourceTurnIds: JSON.parse(archive.source_turn_ids) };
    return draft;
  } finally {
    generating = false;
  }
}

export function resolveDreamPreview(id, keep) {
  if (!pending || id !== pending.draft.id) throw new Error('That dream draft is no longer open.');
  if (keep) {
    const { title, dream, motifs, turnCount, sourceExchangeId, model } = pending.draft;
    recordDream({
      title, summary: dream, motifs, turnCount, sourceExchangeId, model, sourceTurnIds: pending.sourceTurnIds,
      markdownBody: `# ${title}\n\nFictional dream from saved exchange #${sourceExchangeId} · ${model}\n\n${dream}\n\n## Motifs\n${motifs.map(motif => '- ' + motif).join('\n')}\n`,
    });
  }
  pending = null;
  return getDreamConsole();
}
