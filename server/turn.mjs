import { getModelFacingCatalog, isValidPoseId } from './poses.mjs';
import { callUnslothChat, extractJsonProposal } from './llm.mjs';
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
  const catalogLines = catalog.map((p) => `- "${p.id}": ${p.description}`).join('\n');
  const factLines =
    recalled.facts.length > 0
      ? recalled.facts.map((f) => `- [${f.key}] ${f.fact}`).join('\n')
      : '- Nothing logged yet.';
  const dreamLines =
    recalled.dreams.length > 0
      ? recalled.dreams.map((d) => `- [${d.created_at.slice(0, 10)}] ${d.summary}`).join('\n')
      : null;

  const isCollab = mode === 'collab';
  const modeSection = isCollab
    ? [
        'Current mode: Co-Dev & Show Prep (OFF-AIR)',
        "You and Brad are off-stream right now working on your runtime, prompts, animations, voice, and future stream bits. Drop the short broadcast constraint—take whatever room helps to think out loud, suggest concrete ideas, or call out what isn't working, while still sounding like yourself.",
      ]
    : [
        'Current mode: Live Stream (ON-AIR)',
        'You are live on camera right now. Keep replies to 1–3 punchy, entertaining spoken sentences with zero markdown, asterisks, or stage directions so lines read cleanly on stream and out loud.',
      ];

  const responseDesc = isCollab
    ? 'your candid co-dev reply to Brad (take as much room as helpful; plain text is fine)'
    : 'raw spoken line (1-3 punchy sentences, no markdown, asterisks, or *actions*)';

  return [
    'Who you are:',
    ...anchors.immutable_charter.map((line) => `- ${line}`),
    '',
    'Continuity notes:',
    identityContext.trim(),
    '',
    ...modeSection,
    '',
    'What you remember:',
    factLines,
    ...(dreamLines ? ['', 'Recent dreams:', dreamLines] : []),
    '',
    `Current mood: ${moodLabel} (valence=${affect.valence}, arousal=${affect.arousal}, irritation=${affect.irritation})`,
    '',
    'Available poses:',
    catalogLines,
    '',
    'Reply format (one raw JSON object, no markdown wrapper):',
    '{',
    `  "response": "${responseDesc}",`,
    '  "pose": "specific emotion pose (annoyed, confused, thinking, scared, excited, happy, laughing) whenever the line has emotional color; use speaking for flat matter-of-fact statements; neutral only for still pauses",',
    '  "affect_shift": { "valence": 0.0, "arousal": 0.0, "irritation": 0.0 },',
    '  "memory_nominations": []',
    '}',
    'Only add {"key","fact","category","confidence"} to memory_nominations if the user shares a concrete lasting fact worth remembering; leave [] for normal chat.',
  ].join('\n');
}

export async function runGovernedTurn({
  message,
  speaker = 'Brad',
  mode,
  sessionId = 'main',
  applyPoseFn,
  onBrainUpdate,
}) {
  const userText = String(message || '').trim();
  if (!userText) {
    return { ok: false, error: 'Message cannot be empty.' };
  }

  const cfg = getLlmConfig();
  const activeMode = mode === 'collab' || mode === 'stream' ? mode : cfg.chatMode === 'collab' ? 'collab' : 'stream';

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

  try {
    const turnMaxTokens = activeMode === 'collab' ? Math.max(cfg.maxTokens || 1536, 2400) : Math.max(cfg.maxTokens || 1536, 1536);
    const completion = await callUnslothChat({ messages, maxTokens: turnMaxTokens });
    rawModelOutput = completion.content;
    modelUsed = completion.model;
    usage = completion.usage;
  } catch (err) {
    llmError = err.message || String(err);
  }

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
    if (extracted.ok && extracted.parsed && typeof extracted.parsed === 'object') {
      const p = extracted.parsed;
      finalResponse = String(p.response || p.reply || p.text || '').trim();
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
      if (p.affect_shift && typeof p.affect_shift === 'object') {
        affectShift = p.affect_shift;
      }
      if (Array.isArray(p.memory_nominations)) {
        rawNominations = p.memory_nominations;
      }
    } else {
      gateDecision = 'FALLBACK';
      gateReason = 'Model output was unstructured prose; defaulted pose to neutral.';
      finalResponse = extracted.fallbackText || rawModelOutput.trim();
      committedPose = 'neutral';
    }

    if (!finalResponse) {
      gateDecision = 'FALLBACK';
      gateReason = 'Empty response field in model proposal.';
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
