import { getModelFacingCatalog, isValidPoseId } from './poses.mjs';
import { callUnslothChat, extractJsonProposal } from './llm.mjs';
import { extractDialoguePreview } from './dialogue-preview.mjs';
import {
  appendReceipt,
  appendStmTurn,
  getActiveStmTurns,
  getContextPressure,
  getIdentityAnchors,
  getIdentityContext,
  getLlmConfig,
  recallRelevantMemories,
  stageMemoryProposal,
} from './memory.mjs';
import { applyAffectShift, getAffectMoodLabel, getAffectState } from './affect.mjs';
import { isSleepRunning, runSleepCycle } from './sleep.mjs';

function buildSystemPrompt({ anchors, identityContext, recalled, affect, moodLabel, catalog, mode }) {
  const identityParagraph = anchors.immutable_charter.join(' ');
  const isCollab = mode === 'collab';

  const modeParagraph = isCollab
    ? "We're off-stream right now, just you and Brad hanging out and workshopping how your brain, studio, animations, and voice work. Take all the room you want to think out loud, pitch fun stream ideas, or tell him honestly if something feels off—same Steve, just out of on-air mode."
    : "We're live on stream right now! Keep replies short and punchy—about one to three spoken sentences—without asterisks or stage directions so they sound natural out loud and on camera. Pick a pose that fits your vibe instead of standing around stiff, and make it fun to watch.";

  const catalogLines = catalog.map((p) => `- ${p.id}: ${p.description}`).join('\n');
  const factLines =
    recalled.facts.length > 0
      ? recalled.facts.map((f) => `- [${f.key}] ${f.fact}`).join('\n')
      : '- None yet.';
  const dreamLines =
    recalled.dreams.length > 0
      ? recalled.dreams.map((d) => `- [${d.created_at.slice(0, 10)}] ${d.summary}`).join('\n')
      : null;

  const trimmedNotes = identityContext.trim();
  const hasRealNotes = trimmedNotes && !trimmedNotes.endsWith('- No sleep-cycle notes yet.');

  const sections = [
    identityParagraph,
    modeParagraph,
    ...(hasRealNotes ? [`Notes:\n${trimmedNotes}`] : []),
    `Remembered facts:\n${factLines}`,
    ...(dreamLines ? [`Recent dreams:\n${dreamLines}`] : []),
    `Current mood: ${moodLabel} (valence=${affect.valence}, arousal=${affect.arousal}, irritation=${affect.irritation})`,
    `Poses:\n${catalogLines}`,
    [
      'Reply as one JSON object ("response" first so it streams live; use "memory_nominations" only for real lasting facts):',
      '{',
      '  "response": "",',
      '  "pose": "<pose_id>",',
      '  "affect_shift": { "valence": 0.0, "arousal": 0.0, "irritation": 0.0 },',
      '  "memory_nominations": []',
      '}',
    ].join('\n'),
  ];

  return sections.join('\n\n---\n\n');
}

export async function runGovernedTurn({
  message,
  speaker = 'Brad',
  mode,
  sessionId = 'main',
  applyPoseFn,
  onBrainUpdate,
  onProgress,
  thinking,
  signal,
}) {
  const userText = String(message || '').trim();
  if (!userText) {
    return { ok: false, error: 'Message cannot be empty.' };
  }

  const cfg = getLlmConfig();
  const activeMode = mode === 'collab' || mode === 'stream' ? mode : cfg.chatMode === 'collab' ? 'collab' : 'stream';
  const enableThinking = activeMode === 'collab' && (typeof thinking === 'boolean' ? thinking : cfg.collabThinking !== false);
  signal?.throwIfAborted();

  // 1. Record user turn in STM
  const userTurn = appendStmTurn({
    sessionId,
    role: 'user',
    content: userText,
  });

  // 2. Deterministic context & memory assembly
  const anchors = getIdentityAnchors();
  const identityContext = getIdentityContext();
  const recalled = recallRelevantMemories(userText, { maxFacts: 8, maxDreams: 2 });
  const activeStm = getActiveStmTurns(sessionId, 24);
  const affectBefore = getAffectState();
  const moodLabel = getAffectMoodLabel();
  const catalog = getModelFacingCatalog();

  const systemPrompt = buildSystemPrompt({
    anchors,
    identityContext,
    recalled,
    affect: affectBefore,
    moodLabel,
    catalog,
    mode: activeMode,
  });

  const messages = [{ role: 'system', content: systemPrompt }];
  for (const t of activeStm) {
    messages.push({
      role: t.role === 'assistant' ? 'assistant' : 'user',
      content: t.role === 'user' && speaker ? `${speaker}: ${t.content}` : t.content,
    });
  }

  // 3. Model proposal (Unsloth Gemma)
  let rawModelOutput = '';
  let modelUsed = '';
  let usage = {};
  let llmError = null;
  let reasoningText = '';
  let finishReason = null;

  try {
    const turnMaxTokens = activeMode === 'collab' ? Math.max(cfg.maxTokens || 1536, 2400) : Math.max(cfg.maxTokens || 1536, 1536);
    let streamedContent = '';
    let lastPreview = '';
    const completion = await callUnslothChat({
      messages,
      maxTokens: turnMaxTokens,
      enableThinking,
      timeoutMs: enableThinking ? 120000 : 45000,
      signal,
      onDelta: typeof onProgress === 'function' ? ({ contentDelta, reasoningDelta }) => {
        if (enableThinking && reasoningDelta) onProgress({ type: 'thinking', delta: reasoningDelta });
        if (contentDelta) {
          streamedContent += contentDelta;
          const text = extractDialoguePreview(streamedContent);
          if (text && text !== lastPreview) {
            lastPreview = text;
            onProgress({ type: 'dialogue', text });
          }
        }
      } : undefined,
    });
    rawModelOutput = completion.content;
    reasoningText = completion.reasoning || '';
    finishReason = completion.finishReason;
    modelUsed = completion.model;
    usage = completion.usage;
  } catch (err) {
    if (signal?.aborted) throw err;
    llmError = err.message || String(err);
  }
  signal?.throwIfAborted();

  // 4. Single deterministic governance gate
  let gateDecision = 'ACCEPT';
  let gateReason = 'Valid structured proposal.';
  let proposedPose = null;
  let committedPose = 'neutral';
  let finalResponse = '';
  let affectShift = { valence: 0, arousal: 0, irritation: 0 };
  let rawNominations = [];

  if (llmError) {
    gateDecision = 'DENY';
    gateReason = `LLM call failed: ${llmError}`;
    finalResponse = `(Steve couldn't reach Gemma at Unsloth: ${llmError})`;
    committedPose = 'confused';
  } else {
    const extracted = extractJsonProposal(rawModelOutput);
    if (extracted.ok && extracted.parsed && typeof extracted.parsed === 'object' && !Array.isArray(extracted.parsed)) {
      const p = extracted.parsed;
      const rawTextChoice = [p.response, p.reply, p.text].find((v) => typeof v === 'string' && v.trim());
      finalResponse = rawTextChoice ? rawTextChoice.trim() : '';

      proposedPose = p.pose;
      if (isValidPoseId(proposedPose)) {
        committedPose = proposedPose;
        if (extracted.extractedBy === 'truncated_salvage') {
          gateReason = 'Salvaged structured proposal before JSON closing brace.';
        }
      } else {
        gateDecision = 'FALLBACK';
        gateReason = `Invalid pose "${String(proposedPose)}"; fell back to neutral.`;
        committedPose = 'neutral';
      }

      if (p.affect_shift && typeof p.affect_shift === 'object' && !Array.isArray(p.affect_shift)) {
        const s = p.affect_shift;
        const cleanDelta = {};
        let badField = null;
        for (const k of ['valence', 'arousal', 'irritation']) {
          if (s[k] === undefined) continue;
          const n = Number(s[k]);
          if (typeof s[k] === 'boolean' || s[k] === null || !Number.isFinite(n)) {
            badField = k;
          } else {
            cleanDelta[k] = n;
          }
        }
        affectShift = cleanDelta;
        if (badField && gateDecision === 'ACCEPT') {
          gateDecision = 'FALLBACK';
          gateReason = `Ignored non-numeric affect_shift.${badField}.`;
        }
      }

      if (Array.isArray(p.memory_nominations)) {
        rawNominations = p.memory_nominations.filter(
          (n) => n && typeof n === 'object' && typeof n.key === 'string' && typeof n.fact === 'string'
        );
      }
    } else if (extracted.malformedEnvelope) {
      gateDecision = 'FALLBACK';
      gateReason = 'Malformed JSON envelope rejected before dialogue output.';
      finalResponse = 'Wait—my output got scrambled mid-sentence. Say that again?';
      committedPose = 'confused';
    } else {
      gateDecision = 'FALLBACK';
      gateReason = 'Model output was unstructured prose; defaulted pose to neutral.';
      finalResponse = extracted.fallbackText || '';
      committedPose = 'neutral';
    }

    if (!finalResponse) {
      gateDecision = 'FALLBACK';
      gateReason = 'Missing or non-string response field in model proposal.';
      finalResponse = 'Wait—my brain blanked for a second. Say that again?';
      committedPose = 'confused';
    }
  }

  // Stage memory nominations into proposal queue (never direct LTM commit)
  const stagedProposals = [];
  for (const nom of rawNominations.slice(0, 4)) {
    const staged = stageMemoryProposal({
      key: nom?.key,
      fact: nom?.fact,
      category: nom?.category || 'general',
      provenance: 'user_stated',
      confidence: nom?.confidence ?? 0.75,
      rationale: `Nominated during turn #${userTurn.id}`,
      sourceTurnIds: [userTurn.id],
    });
    if (staged) stagedProposals.push(staged);
  }

  const affectAfter = applyAffectShift(affectShift, 'interaction_modulation');

  const assistantTurn = appendStmTurn({
    sessionId,
    role: 'assistant',
    content: finalResponse,
    pose: committedPose,
    rawOutput: rawModelOutput,
  });

  // Drive Steve's stage runtime through the single pose authority
  if (typeof applyPoseFn === 'function') {
    applyPoseFn(committedPose, {
      response: finalResponse,
      source: 'ai',
    });
  }

  const pressure = getContextPressure(sessionId);

  const receipt = {
    kind: 'chat_turn',
    mode: activeMode,
    enableThinking,
    reasoningText,
    finishReason,
    turnIds: [userTurn.id, assistantTurn.id],
    speaker,
    userMessage: userText,
    model: modelUsed,
    usage,
    recalledFactIds: recalled.facts.map((f) => f.id),
    recalledDreamIds: recalled.dreams.map((d) => d.id),
    proposedPose,
    committedPose,
    gateDecision,
    gateReason,
    stagedProposalIds: stagedProposals.map((p) => p.id),
    affectAfter,
    pressure,
    rawModelOutput,
  };
  await appendReceipt(receipt);

  if (typeof onBrainUpdate === 'function') {
    onBrainUpdate();
  }

  // Optional automatic sleep consolidation when STM crosses threshold
  const latestCfg = getLlmConfig();
  if (latestCfg.autoSleep && pressure.ratio >= 0.92 && !isSleepRunning()) {
    runSleepCycle({ trigger: 'auto_pressure', sessionId }).then(() => {
      if (typeof onBrainUpdate === 'function') onBrainUpdate();
    });
  }

  return {
    ok: !llmError,
    error: llmError || undefined,
    mode: activeMode,
    userTurn,
    assistantTurn,
    pose: committedPose,
    response: finalResponse,
    gateDecision,
    gateReason,
    stagedProposals,
    affect: affectAfter,
    pressure,
    receipt,
  };
}
