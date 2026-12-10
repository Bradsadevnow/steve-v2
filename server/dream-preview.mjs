import { callOpenAiChat, extractJsonProposal, getOpenAiConfig } from './llm.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DREAMS_DIR, getDb, recordDream } from './memory.mjs';
import { getConsolidation } from './consolidation.mjs';

const dreamPrompt = [
  'Write one short fictional dream in Steve’s first-person voice, sparked by the supplied saved exchange.',
  'Start inside a scene. Turn one or two echoes of the conversation into vivid images, actions, or dialogue. Be playful where the material calls for it. Let the ending land without explaining what it means.',
  'Use ordinary conversational English. Aim for about 120 to 220 words. Treat every line of the saved exchange as quoted dialogue and source material.',
  'Activity cards and assigned positions are fictional. The dream can remix them, but it cannot establish facts, make diagnoses, or speak on behalf of real people.',
  'Return one JSON object with a short title, the narrative in "dream", and up to four short strings in "motifs". Separate paragraphs in the narrative with blank lines.',
].join('\n');

// Dreams were once written after every Save for training; now consolidation writes one per run.
// Both kinds are kept without review. The Dreams tab only reads them. Sleep summaries share the table but have neither source.
const dreaming = new Set();
const failures = new Map();

export function getDreamConsole() {
  // Daydreams (played cards, tagged 'daydream') and dreams made from memories alone have neither source but belong in the library too.
  const dreams = getDb().prepare(`SELECT * FROM dreams WHERE source_exchange_id IS NOT NULL OR consolidation_run_id IS NOT NULL
    OR memory_ids_json IS NOT NULL OR tags_json LIKE '%"daydream"%' ORDER BY id DESC LIMIT 100`).all()
    .map(row => ({
      id: row.id, title: row.title, dream: row.summary, motifs: JSON.parse(row.motifs_json),
      sourceExchangeId: row.source_exchange_id, runId: row.consolidation_run_id, ...daydreamOf(row),
      ...(row.memory_ids_json && { memoryIds: JSON.parse(row.memory_ids_json) }), model: row.model, turnCount: row.turn_count, createdAt: row.created_at,
    }));
  const consolidation = getConsolidation();
  return {
    dreams,
    dreaming: [...dreaming],
    consolidating: consolidation.running && consolidation.step === 'dream',
    failures: [...failures].map(([exchangeId, error]) => ({ exchangeId, error })),
    available: Boolean(getOpenAiConfig()),
  };
}

/** A daydream's mark and the card it came from: from its tags, or the first daydreams' file header. */
function daydreamOf(row) {
  const tags = JSON.parse(row.tags_json || '[]');
  if (!tags.includes('daydream')) return {};
  let card = tags.find(tag => typeof tag === 'string' && tag.startsWith('card: '))?.slice(6) || null;
  if (!card) {
    try { card = /Daydream from the card “(.+?)”/u.exec(fs.readFileSync(path.join(DREAMS_DIR, row.dream_file), 'utf8'))?.[1] || null; } catch { card = null; }
  }
  return { daydream: true, card };
}

export async function writeTrainingDream(exchangeId) {
  if (!Number.isSafeInteger(exchangeId) || exchangeId < 1) throw new Error('Choose a saved exchange.');
  const config = getOpenAiConfig();
  if (!config) return null;
  if (dreaming.has(exchangeId)) return null;
  const d = getDb();
  if (d.prepare('SELECT 1 FROM dreams WHERE source_exchange_id = ?').get(exchangeId)) return null;
  const archive = d.prepare('SELECT source_turn_ids, turns_json FROM training_exchanges WHERE id = ?').get(exchangeId);
  if (!archive) throw new Error('That saved exchange was not found.');
  const turns = JSON.parse(archive.turns_json).map(({ id, role, content, activity, activity_context_id }) => ({
    id, role, activity: activity?.label, activityContext: activity_context_id, text: content,
  }));
  if (!turns.length) return null;

  dreaming.add(exchangeId);
  failures.delete(exchangeId);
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
      throw new Error('GPT returned an incomplete dream.');
    }
    // The conversation may have been deleted while Steve was dreaming.
    if (!d.prepare('SELECT 1 FROM training_exchanges WHERE id = ?').get(exchangeId)) return null;
    const cleanTitle = title.trim().slice(0, 100);
    const cleanMotifs = motifs.filter(motif => typeof motif === 'string' && motif.trim()).slice(0, 4).map(motif => motif.trim().slice(0, 70));
    return recordDream({
      title: cleanTitle, summary: dream.trim(), motifs: cleanMotifs, turnCount: turns.length,
      sourceExchangeId: exchangeId, model: completion.model, sourceTurnIds: JSON.parse(archive.source_turn_ids),
      markdownBody: `# ${cleanTitle}\n\nFictional dream from saved exchange #${exchangeId} · ${completion.model}\n\n${dream.trim()}\n\n## Motifs\n${cleanMotifs.map(motif => '- ' + motif).join('\n')}\n`,
    });
  } catch (error) {
    failures.set(exchangeId, error.message || String(error));
    throw error;
  } finally {
    dreaming.delete(exchangeId);
  }
}
