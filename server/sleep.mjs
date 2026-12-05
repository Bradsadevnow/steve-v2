import { callOpenAiChat, callUnslothChat, extractJsonProposal, getOpenAiConfig } from './llm.mjs';
import {
  appendReceipt,
  getActiveStmTurns,
  getIdentityAnchors,
  getIdentityContext,
  getDb,
  getLatestIdentityRevision,
  markStmConsolidated,
  recordDream,
  stageMemoryProposal,
  writeIdentityContext,
} from './memory.mjs';
import { resetAffectOnSleep } from './affect.mjs';
import { describeActivity } from './activities.mjs';
import { sourceLineage } from './provenance.mjs';

let sleepRunning = false;

export function isSleepRunning() {
  return sleepRunning;
}

/**
 * Out-of-band Sleep / Dream Consolidation Cycle:
 * 1. Collect unconsolidated STM turns
 * 2. Extract candidate facts into MemoryProposalQueue (never writing LTM directly)
 * 3. Evolve learned identity notes while keeping immutable anchors intact
 * 4. Write a compressed DreamArtifact (dreams/*.md + SQLite index)
 * 5. Mark STM turns consolidated and reset affect trajectory
 */
export async function runSleepCycle({ trigger = 'manual', sessionId = 'main' } = {}) {
  if (sleepRunning) {
    return { ok: false, error: 'Sleep cycle already in progress.' };
  }
  sleepRunning = true;

  try {
    const turns = getActiveStmTurns(sessionId, 120);
    if (turns.length === 0) {
      return { ok: false, error: 'No active short-term turns to consolidate.' };
    }

    const anchors = getIdentityAnchors();
    const currentIdentity = getIdentityContext();
    const transcript = turns
      .map((t) => `[#${t.id} ${t.role} · activity_context=${t.activity_context_id || 'legacy_unknown'}${t.pose ? ` (${t.pose})` : ''}]: ${t.content}`)
      .join('\n');
    const turnIds = turns.map((t) => t.id);
    const lineage = sourceLineage(getDb(), turnIds, 'consolidation_batch');
    const activityContexts = [...new Map(turns.filter(t => t.activity).map(t => [t.activity_context_id, describeActivity(t.activity)])).values()].join('\n');

    let consolidated = null;
    let mode = 'llm';
    let provider = null;
    let model = null;
    let sleepUsage = {};
    let sleepFinishReason = null;
    let sleepRawOutput = '';
    let sleepPrompt = null;

    try {
      const prompt = [
        {
          role: 'system',
          content: [
            '## Role',
            '',
            'You are Steve’s offline Sleep/Dream Memory Consolidator.',
            '',
            '---',
            '',
            '## Output JSON',
            '',
            'Analyze the session transcript and reply with one valid JSON object matching this shape:',
            '',
            '{',
            '  "dream_summary": "2-3 sentence thematic summary of what happened this session",',
            '  "motifs": ["short motif 1", "short motif 2"],',
            '  "tags": ["keyword1", "keyword2", "keyword3"],',
            '  "identity_update": "concise markdown bullets written directly to Steve (e.g. \'Brad is...\', avoiding 3rd-person \'The AI...\' phrasing)",',
            '  "memory_proposals": [',
            '    { "key": "snake_case_key", "fact": "concise user-grounded fact", "category": "preference|project|person|goal", "confidence": 0.85, "rationale": "why worth keeping", "source_turn_ids": [1] }',
            '  ]',
            '}',
            '',
            '---',
            '',
            '## Consolidation Rules',
            '',
            '- Only propose facts directly grounded in what the user said or confirmed; never promote Steve’s own jokes or guesses as facts.',
            '- Cite the exact user turn IDs supporting each proposal. Activity premises, assigned positions, and invented examples are temporary context, not real beliefs or facts. Preserve that distinction in dreams and identity notes too.',
            '- In identity_update, record stable patterns supported by the exchange. A single fictional bit does not establish a lasting trait. Leave the notes alone when the conversation adds no evidence.',
            ...anchors.immutable_charter.map((line) => `- Preserve this pinned identity note: ${line}`),
          ].join('\n'),
        },
        {
          role: 'user',
          content: `Current identity context:\n${currentIdentity}\n\nActivity contexts:\n${activityContexts}\n\nUnconsolidated session turns:\n${transcript}`,
        },
      ];
      sleepPrompt = prompt;

      // Sleep thinks with the same model as chat: GPT when Steve's OpenAI key is set, the local model otherwise.
      // A failed GPT call never falls back to the local model.
      const openAi = getOpenAiConfig();
      provider = openAi ? 'OpenAI' : 'Unsloth';
      const completion = openAi
        ? await callOpenAiChat({ messages: prompt, maxTokens: 16000, timeoutMs: 240000, enableThinking: true }, openAi)
        : await callUnslothChat({ messages: prompt, temperature: 0.35, maxTokens: null, timeoutMs: 180000 });
      model = completion.model || openAi?.chatModel || null;
      sleepRawOutput = completion.content || '';
      sleepUsage = completion.usage || {};
      sleepFinishReason = completion.finishReason ?? null;
      const parsed = extractJsonProposal(sleepRawOutput);
      if (parsed.ok && parsed.parsed && typeof parsed.parsed === 'object' && !Array.isArray(parsed.parsed)) {
        consolidated = parsed.parsed;
      }
    } catch (error) {
      // Without a model there is nothing real to consolidate. Leave the chat and mood untouched.
      const fix = provider === 'OpenAI' ? 'Check the connection and try again.' : 'Start Unsloth and try again.';
      return { ok: false, error: `Sleep needs ${provider === 'OpenAI' ? 'GPT' : 'the local model'}, and it didn't answer. ${fix} Nothing was changed. (${error.message || error})` };
    }

    if (sleepFinishReason === 'length') {
      return { ok: false, error: 'Sleep’s reply was cut off before it finished. Nothing was changed. Try again with fewer turns.' };
    }
    if (!consolidated) {
      return { ok: false, error: `${provider === 'OpenAI' ? 'GPT' : 'The local model'} returned something Sleep could not read. Nothing was changed. Try again.` };
    }

    const stagedProposals = [];
    const rawProposals = Array.isArray(consolidated.memory_proposals) ? consolidated.memory_proposals : [];
    for (const p of rawProposals.slice(0, 8)) {
      const cited = p?.source_turn_ids;
      if (cited !== undefined && (!Array.isArray(cited) || !cited.length || cited.some(id => !Number.isSafeInteger(id) || !turns.some(t => t.id === id && t.role === 'user')))) continue;
      const staged = stageMemoryProposal({
        key: p?.key,
        fact: p?.fact,
        category: p?.category || 'general',
        provenance: 'sleep_extracted',
        confidence: p?.confidence ?? 0.75,
        rationale: p?.rationale || 'Extracted during sleep consolidation',
        sourceTurnIds: cited || turnIds,
        sourceScope: cited ? 'turns' : 'consolidation_batch',
      });
      if (staged) stagedProposals.push(staged);
    }

    if (typeof consolidated.identity_update === 'string' && consolidated.identity_update.trim().length > 20
        && consolidated.identity_update.trim() !== currentIdentity.trim()) {
      writeIdentityContext(consolidated.identity_update, turnIds);
    }

    const dream = recordDream({
      summary: consolidated.dream_summary || `Session of ${turns.length} turns consolidated.`,
      motifs: Array.isArray(consolidated.motifs) ? consolidated.motifs.slice(0, 6) : [],
      tags: Array.isArray(consolidated.tags) ? consolidated.tags.slice(0, 8) : [],
      turnCount: turns.length,
      sourceTurnIds: turnIds,
    });

    const clearedCount = markStmConsolidated(turnIds);
    const affectAfter = resetAffectOnSleep({ sourceTurnIds: turnIds, sourceScope: 'consolidation_batch' });

    await appendReceipt({
      kind: 'sleep_cycle',
      ...lineage,
      identityRevisionId: getLatestIdentityRevision()?.id,
      trigger,
      mode,
      provider,
      model,
      consolidatedTurns: clearedCount,
      proposalsStaged: stagedProposals.length,
      dreamFile: dream.dreamFile,
      usage: sleepUsage,
      finishReason: sleepFinishReason,
      affectAfter,
    });

    return {
      ok: true,
      ...lineage,
      mode,
      provider,
      model,
      consolidatedTurns: clearedCount,
      stagedProposals,
      dream,
      affectAfter,
      usage: sleepUsage,
      finishReason: sleepFinishReason,
      rawOutput: sleepRawOutput,
      prompt: sleepPrompt,
    };
  } finally {
    sleepRunning = false;
  }
}
