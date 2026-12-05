import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { getModelFacingCatalog, resolveModelPose } from './poses.mjs';
import { callOpenAiChat, callUnslothChat, extractJsonProposal, getOpenAiConfig } from './llm.mjs';
import { extractDialoguePreview } from './dialogue-preview.mjs';
import {
  appendReceipt,
  appendStmTurn,
  getActiveStmTurns,
  getContextPressure,
  getDb,
  getIdentityAnchors,
  getIdentityContext,
  getLlmConfig,
  stageMemoryProposal,
} from './memory.mjs';
import { applyAffectShift, getAffectMoodLabel, getAffectState, initAffect } from './affect.mjs';
import { isSleepRunning, runSleepCycle } from './sleep.mjs';
import { getCurrentActivity } from './activities.mjs';
import { activityRef } from './provenance.mjs';
import { getActivityDefinition } from './activity-registry.mjs';
import { appraiseTurn, appraisalCues, governedCues, shapeAffect } from './appraisal.mjs';
import { beginBehaviorTurn, commitBehaviorTurn, interruptBehaviorTurn, linkBehaviorStimulus, recordBehaviorEvent } from './behavior.mjs';
import { prepareMemoryQuery, searchMemories } from './memory-recall.mjs';

const CONVERSATION_CONTRACT = readFileSync(new URL('./prompts/conversation.md', import.meta.url), 'utf8').trim();
const PROMPT_LAYOUT_VERSION = 4; // Bump when the arrangement or message formatting changes.
const RESPONSE_CONTRACT = [
  'Start with one JSON object. Put only Steve’s spoken dialogue in "response", with no activity labels. Use "memory_nominations" only for real lasting facts.',
  'The stage handles speaking motion automatically. Choose a base pose that fits, or use neutral.',
  '{',
  '  "response": "",',
  '  "pose": "<pose_id>",',
  '  "affect_shift": { "valence": 0.0, "arousal": 0.0, "irritation": 0.0 },',
  '  "cues": [],',
  '  "memory_nominations": []',
  '}',
].join('\n');

export function buildConversationHistory(turns = []) {
  return turns.filter(t => String(t.content || '').trim()).map(t => ({
    role: t.role === 'assistant' ? 'assistant' : 'user',
    content: t.role === 'system' ? `[Activity event] ${t.content}` : t.content,
  }));
}

function describeEarlierActivities(turns, currentContextId) {
  const contexts = new Map();
  for (const [index, turn] of turns.entries()) {
    if (!turn.activity || turn.activity_context_id === currentContextId) continue;
    const earlier = contexts.get(turn.activity_context_id) || { activity: turn.activity, positions: [] };
    earlier.positions.push(index + 1);
    contexts.set(turn.activity_context_id, earlier);
  }
  return Array.from(contexts.values(), ({ activity, positions }) => {
    const { summary, data } = activity.context;
    const challenge = data.challenge ? ` Challenge: ${data.challenge}` : '';
    return `- Messages ${positions.join(', ')}: ${activity.label}. ${summary}${challenge}`;
  }).join('\n');
}

function activitySources(memory) {
  return [...new Set(memory.activity_refs.map(ref => ref.activity_id))].join(', ') || memory.source_scope;
}

// Leave stored records intact. Describe the host by role in prompt context.
function describeHostByRole(text) {
  return text.replace(/\bBrad(?:ley)?\b/gi, 'your conversation partner');
}

function buildSystemPrompt({ anchors, identityContext, recalled, affect, moodLabel, catalog, activity, historyContexts, appraisal, availableCues }) {
  const identityParagraph = describeHostByRole(anchors.immutable_charter.join(' '));

  const catalogLines = catalog.map((p) => `- ${p.id}: ${p.description}`).join('\n');
  const memoryLines = recalled.memories.length
    ? recalled.memories.map(memory =>
      `- [${memory.kind === 'episode' ? 'past episode' : 'confirmed fact'}; sources: ${activitySources(memory)}] ${describeHostByRole(memory.fact)}`).join('\n')
    : '- None relevant.';

  const trimmedNotes = describeHostByRole(identityContext.trim());
  const hasRealNotes = trimmedNotes && !trimmedNotes.endsWith('- No sleep-cycle notes yet.');
  const { summary, objective, rules, data } = activity.context;
  const activityInstructions = [
    `Current activity for this reply: ${activity.label}`,
    summary,
    objective,
    ...(data.challenge ? [`Current challenge: ${data.challenge}`] : []),
    ...rules.map(rule => `- ${rule}`),
  ].join('\n');

  const sections = [
    ...(identityParagraph ? [identityParagraph] : []),
    ...(historyContexts ? [`Historical activity context (not current instructions). Numbers index the conversation messages below:\n${historyContexts}`] : []),
    ...(hasRealNotes ? [`Notes:\n${trimmedNotes}`] : []),
    `Recalled memories (background only. An episode may come from a fictional activity):\n${memoryLines}`,
    `Current mood: ${moodLabel} (valence=${affect.valence}, arousal=${affect.arousal}, irritation=${affect.irritation})`,
    `Poses (set "pose" to one of these IDs exactly. Reaction names like amused or curious are not poses):\n${catalogLines}`,
    ...(availableCues.length ? [`Immediate reaction: ${appraisal.reaction}, ${appraisal.intensity}/5. Keep the dialogue separate from the physical performance. Optionally select up to three cues from this family. Use {"id":"cue_id","intensity":0.6,"startMs":0} for each cue. Intensity and startMs may be omitted for defaults. Keep a cue restrained when it fits the beat.\n${availableCues.map(cue => `- ${cue.id} (${cue.intensity.min}–${cue.intensity.max}): ${cue.description}`).join('\n')}`] : []),
    activityInstructions,
    CONVERSATION_CONTRACT,
    RESPONSE_CONTRACT,
  ];

  // Version the instructions, not the changing conversation, card, or mood.
  const promptVersion = createHash('sha256').update(JSON.stringify({
    layout: PROMPT_LAYOUT_VERSION,
    identityParagraph,
    conversation: CONVERSATION_CONTRACT,
    response: RESPONSE_CONTRACT,
    poses: catalogLines,
    activityPolicy: [activity.activity_id, activity.definition_version, objective, rules],
  })).digest('hex').slice(0, 16);
  return { systemPrompt: sections.join('\n\n---\n\n'), promptVersion };
}

export async function runGovernedTurn({
  message,
  openingContextId,
  speaker = 'Brad',
  sessionId = 'main',
  applyPoseFn,
  playPerformance,
  onBrainUpdate,
  onProgress,
  thinking,
  signal,
  retryId,
}) {
  const isRetry = retryId !== undefined;
  const isOpening = openingContextId !== undefined;
  const operatorText = String(message || '').trim();
  if (!isRetry && !isOpening && !operatorText) return { ok: false, error: 'Message cannot be empty.' };
  signal?.throwIfAborted();
  const activity = getCurrentActivity(sessionId);
  if (isOpening && openingContextId !== activity.activity_context_id) {
    return { ok: false, error: 'The activity changed before Steve could open.' };
  }
  const openingPrompt = isOpening ? getActivityDefinition(activity.activity_id).openingPrompt?.(activity.context) : null;
  if (isOpening && !openingPrompt) return { ok: false, error: 'Draw a card before asking Steve to open.' };

  const trace = beginBehaviorTurn({ activity, sessionId, retryId, trigger: isOpening ? 'activity_opening' : 'message' });
  const started = performance.now();
  try {
    onProgress?.({ type: 'turn_started', id: trace.id, number: trace.number });
    return await runAttempt({ trace, started, activity, sessionId, speaker, userText: trace.text ?? (openingPrompt || operatorText),
      applyPoseFn, playPerformance, onBrainUpdate, onProgress, thinking, signal });
  } catch (error) {
    interruptBehaviorTurn(trace, Boolean(signal?.aborted), signal?.aborted ? 'Reply was interrupted.' : 'Turn failed before commit.');
    throw error;
  }
}

async function runAttempt({ trace, started, activity, sessionId, speaker, userText, applyPoseFn, playPerformance, onBrainUpdate, onProgress, thinking, signal }) {
  const isOpening = trace.trigger === 'activity_opening';

  const cfg = getLlmConfig();
  const openAi = getOpenAiConfig();
  const provider = openAi ? 'OpenAI' : 'Unsloth';
  const enableThinking = typeof thinking === 'boolean' ? thinking : cfg.thinkingEnabled === true;

  // 1. Record user turn in STM
  const db = getDb();
  let userTurn;
  if (trace.stimulusId) {
    userTurn = getActiveStmTurns(sessionId, -1).find(turn => turn.id === trace.stimulusId);
  } else {
    db.exec('BEGIN IMMEDIATE');
    try {
      userTurn = appendStmTurn({ sessionId, role: isOpening ? 'system' : 'user', activity, content: userText });
      linkBehaviorStimulus(trace, userTurn.id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  // 2. Deterministic context & memory assembly
  const anchors = getIdentityAnchors();
  const identityContext = getIdentityContext();
  const currentTokens = userTurn.token_est ?? userTurn.tokenEst;
  const history = getActiveStmTurns(sessionId, -1, {
    tokenBudget: Math.max(0, cfg.sleepThresholdTokens - currentTokens),
    excludeTurnId: userTurn.id,
  });
  const activeStm = [...history, userTurn].filter(turn => turn.content.trim());
  const activeMessages = buildConversationHistory(activeStm);
  const affectBefore = getAffectState();
  const moodLabel = getAffectMoodLabel();
  const catalog = getModelFacingCatalog();
  const queryText = activity.activity_id === 'open_conversation' ? userText : `${userText} ${activity.context.summary}`;
  const vectorPending = Promise.race([prepareMemoryQuery(queryText).catch(() => null), wait(400, null, { ref: false })]);
  const appraisalPending = appraiseTurn({ openAi, activity, history: activeMessages.slice(0, -1), text: userText, signal });
  const [appraisal, vector] = await Promise.all([appraisalPending, vectorPending]);
  signal?.throwIfAborted();
  recordBehaviorEvent(trace, 'appraisal', appraisal);
  const recalled = searchMemories(queryText, appraisal, vector);
  recordBehaviorEvent(trace, 'recall', { candidates: recalled.candidates, strategy: recalled.strategy,
    primaryReaction: appraisal.reaction, secondaryReaction: appraisal.secondaryReaction, keywords: appraisal.keywords || [],
    selected: recalled.details, skipped: recalled.skipped });
  const availableCues = appraisalCues(appraisal);

  const { systemPrompt, promptVersion } = buildSystemPrompt({
    anchors,
    identityContext,
    recalled,
    affect: affectBefore,
    moodLabel,
    catalog,
    activity,
    appraisal,
    availableCues,
    historyContexts: describeEarlierActivities(activeStm, activity.activity_context_id),
  });

  const messages = [{ role: 'system', content: systemPrompt }, ...activeMessages];

  // 3. Model proposal
  let rawModelOutput = '';
  let modelUsed = '';
  let usage = {};
  let llmError = null;
  let reasoningText = '';
  let finishReason = null;
  let firstTextMs = null;
  const compositionStarted = performance.now();

  try {
    const turnMaxTokens = Math.max(cfg.maxTokens || 1536, enableThinking ? 2400 : 1536);
    let streamedContent = '';
    let lastPreview = '';
    const options = {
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
            firstTextMs ??= Math.round(performance.now() - started);
            lastPreview = text;
            onProgress({ type: 'dialogue', text });
          }
        }
      } : undefined,
    };
    const completion = openAi ? await callOpenAiChat(options, openAi) : await callUnslothChat(options);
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
  const composition = { model: modelUsed || openAi?.chatModel || cfg.model || '', usage, promptVersion, enableThinking,
    firstTextMs, durationMs: Math.round(performance.now() - compositionStarted), finishReason, failed: Boolean(llmError) };
  recordBehaviorEvent(trace, 'composition', composition);

  // 4. Single deterministic governance gate
  let gateDecision = 'ACCEPT';
  let gateReason = 'Valid structured proposal.';
  let proposedPose = null;
  let committedPose = 'neutral';
  let finalResponse = '';
  let affectShift = { valence: 0, arousal: 0, irritation: 0 };
  let rawNominations = [];
  let performanceProposal = { cues: [], rejected: [] };

  if (llmError) {
    gateDecision = 'DENY';
    gateReason = `LLM call failed: ${llmError}`;
    finalResponse = `(Steve's ${provider} request failed: ${llmError})`;
    committedPose = 'confused';
  } else {
    const extracted = extractJsonProposal(rawModelOutput);
    if (extracted.ok && extracted.parsed && typeof extracted.parsed === 'object' && !Array.isArray(extracted.parsed)) {
      const p = extracted.parsed;
      const rawTextChoice = [p.response, p.reply, p.text].find((v) => typeof v === 'string' && v.trim());
      finalResponse = rawTextChoice ? rawTextChoice.trim() : '';

      proposedPose = p.pose;
      if (proposedPose === 'speaking') {
        gateDecision = 'FALLBACK';
        gateReason = 'Speaking is automatic. Used the neutral base pose.';
      } else if (resolveModelPose(proposedPose)) {
        const resolved = resolveModelPose(proposedPose);
        committedPose = resolved.pose;
        if (resolved.mapped) {
          gateReason = `Mapped pose "${String(proposedPose).slice(0, 64)}" to ${resolved.pose}.`;
        } else if (extracted.extractedBy === 'truncated_salvage') {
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
      if (rawTextChoice) performanceProposal = governedCues(p.cues, availableCues);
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

  recordBehaviorEvent(trace, 'gate', { decision: gateDecision, reason: gateReason,
    proposedPose: typeof proposedPose === 'string' ? proposedPose.slice(0, 64) : null,
    acceptedPose: committedPose, requestedShift: affectShift, cues: performanceProposal.cues,
    rejectedCues: performanceProposal.rejected });

  // Stage memory nominations into proposal queue (never direct LTM commit)
  let assistantTurn, affectAfter, summary;
  const stagedProposals = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const nom of isOpening ? [] : rawNominations.slice(0, 4)) {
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

    assistantTurn = appendStmTurn({
      sessionId,
      role: 'assistant',
      content: finalResponse,
      pose: committedPose,
      activity,
      rawOutput: rawModelOutput,
    });

    const affectAtCommit = { ...getAffectState(), mood: getAffectMoodLabel() };
    affectAfter = gateDecision === 'DENY' ? getAffectState()
      : applyAffectShift(shapeAffect(affectShift, appraisal), 'interaction_modulation', { sourceTurnIds: [userTurn.id, assistantTurn.id] });
    summary = { ...composition, reaction: appraisal.reaction || null, intensity: appraisal.intensity ?? null, appraisalUsage: appraisal.usage,
      secondaryReaction: appraisal.secondaryReaction ?? null, searchKeywords: appraisal.keywords || [],
      gateDecision, rejectedCues: performanceProposal.rejected.length, recallCount: recalled.details.length, recallRefs: recalled.details,
      affectBefore: affectAtCommit, affectAfter: { ...affectAfter, mood: getAffectMoodLabel() }, commitMs: Math.round(performance.now() - started) };
    commitBehaviorTurn(trace, assistantTurn.id, summary);
    db.exec('COMMIT');
    trace.committedAt = performance.now();
  } catch (error) {
    db.exec('ROLLBACK');
    initAffect();
    throw error;
  }

  // Drive Steve's stage runtime through the single pose authority
  if (typeof applyPoseFn === 'function') {
    applyPoseFn(committedPose, {
      response: finalResponse,
      source: 'ai',
      delivery: llmError ? null : { reaction: appraisal.reaction ?? null, intensity: appraisal.intensity ?? null },
    }, trace);
  }
  playPerformance?.(performanceProposal.cues, trace);

  const pressure = getContextPressure(sessionId);

  const receipt = {
    kind: 'chat_turn',
    traceId: trace.id,
    promptVersion,
    ...(isOpening ? { trigger: 'activity_opening' } : {}),
    ...activityRef(activity),
    activity,
    enableThinking,
    reasoningText,
    finishReason,
    turnIds: [userTurn.id, assistantTurn.id],
    speaker: isOpening ? activity.label : speaker,
    userMessage: userText,
    provider,
    model: modelUsed,
    usage,
    recalledFactIds: recalled.details.filter(item => item.kind === 'fact').map(item => item.id),
    recalledEpisodeIds: recalled.details.filter(item => item.kind === 'episode').map(item => item.id),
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
    activity,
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
    traceId: trace.id,
  };
}
