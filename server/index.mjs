import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { POSES, getModelFacingCatalog, isValidPoseId } from './poses.mjs';
import {
  admitFact,
  clearActiveExchange,
  getActiveStmTurns,
  getConversationTitle,
  getContextPressure,
  getIdentityAnchors,
  getIdentityContext,
  getLatestIdentityRevision,
  getPublicLlmConfig,
  getRecentDreams,
  getRecentReceipts,
  closeMemoryStore,
  DATA_DIR,
  getDb,
  initMemoryStore,
  listActiveFacts,
  listProposals,
  listTrainingExchanges,
  reviewProposal,
  saveLlmConfig,
  supersedeFactById,
  listAffectHistory,
} from './memory.mjs';
import { AFFECT_BASELINE, getAffectMoodLabel, getAffectState, initAffect } from './affect.mjs';
import { fetchUnslothModels, getOpenAiConfig } from './llm.mjs';
import { isSleepRunning, runSleepCycle } from './sleep.mjs';
import { getDreamConsole } from './dream-preview.mjs';
import { getBedtime, getConsolidation, listDreamMoons, onRunDream, onRunStep, reviewIdentityProposal, startConsolidation } from './consolidation.mjs';
import { anchorImagePath, getImaginationSnapshot, isFleshingOut, paintImaginationAnchor, seedImaginationFromDreams, startFleshOut, startPaintAnchors } from './imagination.mjs';
import { dealDaydream, getDaydream, playDaydream, redrawDaydreamHand } from './daydream.mjs';
import { CHAT_STAGE_LEAD_IN_MS, createShowPlayer, deleteShow, getShowConsole, queueShowForDream, redoActions, sceneAudioPath, scenePicturePath, setShowVoiceEngine, startPainting, startShow, startVoice } from './dream-show.mjs';
import { deleteSnapshot, listSnapshots, restoreSnapshot, takeSnapshot } from './memory-snapshots.mjs';
import { deleteMemoryExchange, extractMemoryExchange, getMemoryExchange, listMemoryExchanges } from './memory-extraction.mjs';
import { getConversationPrompt, getLastPrompt, runGovernedTurn } from './turn.mjs';
import { getConversationActivity, getCurrentActivity, changeActivity, listActivities, listStarterDraws } from './activities.mjs';
import { getPremiseDeckConfig, savePremiseDeckConfig } from './premise-deck.mjs';
import { getStarterDeckConfig, saveStarterDeckConfig } from './starter-deck.mjs';
import { createStageSpeech } from './speech.mjs';
import { createVoiceEngine } from './voice-engine.mjs';
import {
  UW_PROP_CATALOG,
  UW_SET_CATALOG,
  clearStageProps,
  getActiveStageSet,
  listActiveStageProps,
  removeStageProp,
  setActiveStageSet,
  spawnStageProp,
} from './stage-props.mjs';
import { createVoiceStream, stripSpeechTags } from './voice-stream.mjs';
import { APPRAISAL_FAMILIES } from './appraisal.mjs';
import { currentReactionId, reactionCatalog } from './reactions.mjs';
import { createStagePerformance } from './stage-performance.mjs';
import { getBehaviorDetail, getBehaviorPlayback, getToolReceipt, latestCommittedBehaviorTurn, listBehaviorTurns, listToolReceipts, recordBehaviorEvent, recoverBehaviorTurns, saveBehaviorFeedback } from './behavior.mjs';
import { applyDeckAction, applyWhimsyAction, onStageAssetChange, onWhimsyChange, setToolFrozen, toolState, undoToolReceipt } from './tools/runtime.mjs';
import { keepEpisode, listMemoryLibrary, MEMORY_RECALL_WINDOW, refreshMemoryIndex } from './memory-recall.mjs';
import { addMemoryLink, isSuggestingLinks, linkAfterReview, linkPassStatus, listMemoryLinks, listMemoryMerges, listReplacedMemories, removeMemoryLink, reviewMemoryLink, reviewMemoryMerge, startLinkPass } from './memory-links.mjs';
import { listRetiredMemories, reviveMemory } from './memory-sleep.mjs';

initMemoryStore();
initAffect();
recoverBehaviorTurns();

/** After a review or extraction, Steve may now be due for bed: the cockpit and stage hear about it at once. */
function autoConsolidate() {
  try {
    if (getBedtime().due) broadcastBrain();
  } catch (error) {
    console.warn('Bedtime check:', error.message);
  }
}

/** Why Steve can't chat because of bedtime, or '' if he can. */
function bedtimeBlockReason() {
  const bedtime = getBedtime();
  if (bedtime.running) return 'Steve is asleep, dreaming. He’ll be back when he wakes up.';
  if (bedtime.due) return 'Steve is too sleepy to chat. Tuck him in first.';
  return '';
}

/** Tuck Steve in: the consolidation run, as an event the cockpit and stage both follow. */
function startBedtime(trigger = 'bedtime') {
  const started = startConsolidation({ trigger });
  if (started.busy) return started;
  showPlayer.stop('Steve went to bed.');
  console.log(`Bedtime: consolidation run #${started.runId} started.`);
  started.done.then(run => {
    updateMemoryIndex();
    broadcastBrain();
    broadcast({ type: 'bedtime_wake', run });
  });
  return started;
}

/** Why memory can't be swapped out right now, or '' if it can. */
function memoryBusyReason() {
  if (getConsolidation().running) return 'Steve is consolidating.';
  if (isSuggestingLinks()) return 'Steve is finding links.';
  if (isFleshingOut()) return 'Steve is fleshing out his imagination.';
  if (isSleepRunning()) return 'Steve is sleeping on his notes.';
  return '';
}

/**
 * After a review: once the conversation is fully decided, its new memories get a focused link
 * pass in the background (suggestions wait for review), then consolidation may start on its own.
 */
function linkReviewedConversation(proposalId, indexed) {
  linkAfterReview(proposalId, { prepare: () => indexed })
    .then(result => {
      if (!result) return;
      if (result.busy) console.log(`Links for conversation #${result.conversation} wait for consolidation: Steve was already finding links.`);
      else console.log(`Linked conversation #${result.conversation}: ${result.added} suggestion(s) for ${result.memories} new memories.`);
      if (result.added) broadcastBrain();
    })
    .catch(error => console.warn('Linking after review:', error.message))
    .finally(autoConsolidate);
}

function updateMemoryIndex() {
  refreshMemoryIndex().catch(error => console.warn('Memory indexing:', error.message));
}

updateMemoryIndex();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const OUTFITS_DIR = path.join(ROOT_DIR, 'outfits');
const VENDOR_DIR = path.join(ROOT_DIR, 'node_modules');

function getRuntimePoses() {
  const out = {};
  for (const [id, def] of Object.entries(POSES)) {
    const rel = def.vrma ? def.vrma.replace(/^\/+/, '') : '';
    const vrmaAvailable = rel ? fsSync.existsSync(path.join(PUBLIC_DIR, rel)) : false;
    out[id] = { ...def, vrmaAvailable };
  }
  return out;
}

const PORT = Number(process.env.PORT || 3737);
/** Changes on every restart, so an open stage knows to pick up new code. */
const BOOT_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const HOST = process.env.HOST || '127.0.0.1';
const CAMERA_PRESETS = new Set(['face', 'bust', 'waist', 'full']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.vrm': 'model/gltf-binary',
  '.vrma': 'model/gltf-binary',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.lol': 'text/plain; charset=utf-8',
  '.mal': 'text/plain; charset=utf-8',
  '.bf': 'text/plain; charset=utf-8',
  '.bfg': 'text/plain; charset=utf-8',
  '.piet': 'text/plain; charset=utf-8',
  '.frac': 'text/plain; charset=utf-8',
  '.spl': 'text/plain; charset=utf-8',
  '.i': 'text/plain; charset=utf-8',
  '.ni': 'text/plain; charset=utf-8',
};

const state = {
  activePose: 'neutral',
  stickyPose: 'neutral',
  lastResponse: '',
  source: 'system',
  updatedAt: new Date().toISOString(),
  revertAt: null,
  stage: {
    background: 'room',
    cameraPreset: 'bust',
    showCaption: false,
    showChatOverlay: true,
    showChatBox: false,
    showMusicTitle: true,
    autoBlink: true,
    idleMotion: true,
    effectsEnabled: true,
  },
  history: [],
};

let impulseTimer = null;
const impulseReturnStack = [];
const clients = new Set();
let deckCockpit = null;
// STEVE_VOICE_ENGINE: "vox" (default) streams VoxCPM2 while Steve writes; "clip" speaks one clip after
// the reply; "off" keeps Steve silent.
const voiceMode = ['vox', 'clip', 'off'].includes(process.env.STEVE_VOICE_ENGINE) ? process.env.STEVE_VOICE_ENGINE : 'vox';
const voiceEngine = createVoiceEngine({ found: voiceMode === 'vox' ? undefined : null });
const stageSpeech = createStageSpeech({
  available: voiceMode !== 'off',
  onClear: () => voiceStream?.cancel('Steve’s audio was cleared.'),
  onState(payload) {
    for (const client of wss.clients) {
      if (client.readyState === 1 && client.role === 'controls') {
        client.send(JSON.stringify(payload));
      }
      // Nobody holds Steve's voice: tell the other stages, so one can take it.
      else if (client.readyState === 1 && client.role === 'stage' && !payload.stageReady) {
        client.send(JSON.stringify(stageSpeech.getState(client)));
      }
    }
  },
});
// The first stage reports what the stage played. A hidden tab draws no frames and never reports, so the
// stage with Steve's voice goes first while it is on screen, then any other visible stage.
function getPerformanceStages() {
  const voiceOwner = stageSpeech.getOwner();
  const stages = [...clients].filter(client => client.role === 'stage' && client.performanceReady && client.readyState === 1);
  const rank = stage => (stage.visible === false ? 2 : 0) + (stage === voiceOwner ? 0 : 1);
  return stages.sort((a, b) => rank(a) - rank(b));
}

// A stage page loaded before streaming existed ignores voice chunks; it gets the clip voice instead.
const streamingStageLive = () => stageSpeech.isLive() && stageSpeech.getOwner()?.voiceStream === true;
const voiceStream = createVoiceStream({
  engine: voiceEngine,
  send(message) {
    if (!streamingStageLive()) return false;
    stageSpeech.getOwner().send(JSON.stringify(message));
    return true;
  },
  // Only used when nothing was heard yet, so Steve never repeats himself in another voice.
  fallback: text => stageSpeech.say(stripSpeechTags(text)),
  record(turn, summary) {
    recordBehaviorEvent(turn, 'voice', summary);
    broadcastBehavior(turn.id);
  },
});
if (voiceMode === 'vox') void voiceEngine.start();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { voiceEngine.stop(); process.exit(0); });
process.once('exit', () => voiceEngine.stop());
const stagePerformance = createStagePerformance({
  getStages: getPerformanceStages,
  voiceStage: () => stageSpeech.getOwner(),
  publish(payload) {
    const message = JSON.stringify(payload);
    for (const client of clients) if (client.role === 'controls' && client.readyState === 1) client.send(message);
  },
  onPlayback(trace, outcome) {
    if (showPlayer.isShowTurn(trace.id)) return;   // dream shows aren't chat turns
    const eventId = recordBehaviorEvent(trace, 'performance', outcome);
    broadcastBehavior(trace.id, null, { ...outcome, eventId });
  },
});
// Dream Theater: every consolidation dream gets a show; Brad starts each one himself.
setShowVoiceEngine(voiceEngine);
onRunDream(dreamId => queueShowForDream(dreamId));
// Each step of a run reaches the cockpit and stage as it happens, so bedtime plays out live.
onRunStep(() => broadcastBrain());
const showPlayer = createShowPlayer({
  send(message) {
    if (!streamingStageLive()) return false;
    stageSpeech.getOwner().send(JSON.stringify(message));
    return true;
  },
  isLive: streamingStageLive,
  perform: (cues, trace, options) => stagePerformance.play(cues, trace, options),
  stopPerformance: reason => stagePerformance.stop(reason),
  broadcast: payload => broadcast(payload),
  // The chat's stage gets a moment to open the dream window before the story starts.
  leadInMs: () => (stageSpeech.getOwner()?.embedded ? CHAT_STAGE_LEAD_IN_MS : 0),
});
let chatsInProgress = 0;
let manualStageRevision = 0;
const STAGE_LISTENING_DELAY_MS = 700;
let stageListeningTimer = null;
let stageListeningTurn = null;
let deliveryUntil = 0;
let feedbackTarget = null;

function scheduleStageListening(turnId) {
  stageListeningTimer = setTimeout(() => {
    stageListeningTimer = null;
    stageListeningTurn = turnId;
    broadcast({ type: 'stage_listening', active: true, turnId });
  }, STAGE_LISTENING_DELAY_MS);
  stageListeningTimer.unref();
}

function stopStageListening() {
  clearTimeout(stageListeningTimer);
  stageListeningTimer = null;
  if (stageListeningTurn === null) return;
  const turnId = stageListeningTurn;
  stageListeningTurn = null;
  broadcast({ type: 'stage_listening', active: false, turnId });
}

function takeManualStageControl() {
  manualStageRevision++;
  stopStageListening();
}

function broadcastBehavior(id, quickRating = null, playback) {
  const event = JSON.stringify({ type: 'behavior_update', id, feedbackTarget, quickRating, playback });
  for (const client of clients) if (client.role === 'controls' && client.readyState === 1) client.send(event);
}

function recordHistory(entry) {
  state.history.unshift({
    ...entry,
    timestamp: new Date().toISOString(),
  });
  if (state.history.length > 25) {
    state.history.length = 25;
  }
}

function getClientCounts() {
  let stages = 0;
  let controls = 0;
  let agents = 0;
  for (const client of clients) {
    if (client.readyState !== 1) continue;
    if (client.role === 'stage') stages += 1;
    else if (client.role === 'controls') controls += 1;
    else if (client.role === 'agent') agents += 1;
  }
  const owner = stageSpeech.getOwner();
  const stageList = [...clients].filter(client => client.readyState === 1 && client.role === 'stage')
    .map(client => ({ voice: client === owner, ready: Boolean(client.performanceReady), visible: client.visible !== false }));
  return { stages, controls, agents, stageList };
}

// One render at a time (Brad, 2026-12-10): while the cockpit shows the stage behind its chat, every other stage
// (an OBS or /stage tab) rests and draws nothing, and wakes again when the cockpit's stage goes away.
function syncStageRest() {
  const stages = [...clients].filter(client => client.role === 'stage' && client.readyState === 1);
  const resting = stages.some(client => client.embedded);
  for (const client of stages) {
    if (client.embedded) continue;
    if (client.resting === resting) continue;
    client.resting = resting;
    client.send(JSON.stringify({ type: 'stage_rest', resting }));
  }
  // His voice follows the Steve you can see: a resting stage lets go of it (a mute stays a mute), and whichever
  // stage is drawing him hears that it's free, so it claims it (its lip sync needs the voice to be its own).
  const owner = stageSpeech.getOwner();
  if (resting && owner && !owner.embedded) stageSpeech.setEnabled(owner, false);
  if (!stageSpeech.getOwner()) {
    for (const client of stages) if (!resting || client.embedded) client.send(JSON.stringify(stageSpeech.getState(client)));
  }
}

function broadcast(payload) {
  const message = JSON.stringify({
    ...payload,
    clients: getClientCounts(),
  });
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(message);
    }
  }
}

function clearImpulseTimer() {
  if (impulseTimer) {
    clearTimeout(impulseTimer);
    impulseTimer = null;
  }
}

function applyPose(poseId, { response = '', source = 'human' } = {}) {
  if (!isValidPoseId(poseId)) {
    return { ok: false, error: `Unknown pose "${poseId}".` };
  }

  const poseDef = POSES[poseId];
  const previousPose = state.activePose;
  const interrupted = impulseTimer !== null;

  if (source !== 'ai' && source !== 'lifecycle-return') takeManualStageControl();
  if (source !== 'lifecycle-return') {
    deliveryUntil = 0;
    stagePerformance.stop(source === 'ai' ? 'Replaced by a chat pose' : 'Manual pose override');
  }

  clearImpulseTimer();

  state.activePose = poseId;
  state.source = source;
  state.lastResponse = typeof response === 'string' ? response : '';
  state.updatedAt = new Date().toISOString();

  if (poseDef.lifecycle === 'sticky') {
    impulseReturnStack.length = 0;
    state.stickyPose = poseId;
    state.revertAt = null;
  } else {
    const durationMs = poseDef.durationMs ?? 2400;
    if (source !== 'lifecycle-return' && previousPose && previousPose !== poseId) {
      impulseReturnStack.push(previousPose);
      if (impulseReturnStack.length > 6) impulseReturnStack.shift();
    }
    const returnPose = impulseReturnStack.length > 0 ? impulseReturnStack.pop() : (state.stickyPose || 'neutral');
    state.revertAt = Date.now() + durationMs;
    impulseTimer = setTimeout(() => {
      impulseTimer = null;
      applyPose(returnPose, { source: 'lifecycle-return' });
    }, durationMs);
  }

  recordHistory({
    from: previousPose,
    to: poseId,
    source,
    interrupted,
    response: state.lastResponse || undefined,
  });

  broadcast({
    type: 'state_update',
    reason: interrupted ? 'pose_interrupted' : 'pose_changed',
    state,
  });

  return { ok: true, state };
}

function updateStageSettings(patch = {}) {
  const allowedBackgrounds = new Set(['studio', 'room', 'green', 'blue', 'slate', 'transparent']);

  if (typeof patch.background === 'string' && allowedBackgrounds.has(patch.background)) {
    state.stage.background = patch.background;
  }
  if (CAMERA_PRESETS.has(patch.cameraPreset)) {
    state.stage.cameraPreset = patch.cameraPreset;
  }
  if (typeof patch.showCaption === 'boolean') {
    state.stage.showCaption = patch.showCaption;
  }
  if (typeof patch.showChatOverlay === 'boolean') {
    state.stage.showChatOverlay = patch.showChatOverlay;
  }
  if (typeof patch.showChatBox === 'boolean') {
    state.stage.showChatBox = patch.showChatBox;
  }
  if (typeof patch.showMusicTitle === 'boolean') {
    state.stage.showMusicTitle = patch.showMusicTitle;
  }
  if (typeof patch.autoBlink === 'boolean') {
    state.stage.autoBlink = patch.autoBlink;
  }
  if (typeof patch.idleMotion === 'boolean') {
    state.stage.idleMotion = patch.idleMotion;
  }
  if (typeof patch.effectsEnabled === 'boolean') {
    state.stage.effectsEnabled = patch.effectsEnabled;
  }

  state.updatedAt = new Date().toISOString();
  broadcast({
    type: 'state_update',
    reason: 'stage_settings',
    state,
  });
}

async function serveFile(res, baseDir, relPath) {
  const resolved = path.resolve(baseDir, relPath);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(JSON.stringify(data));
}

function getBrainSnapshot() {
  const openAi = getOpenAiConfig();
  const activity = getCurrentActivity();
  const pressure = getContextPressure('main');
  const stmTurns = getActiveStmTurns('main', -1, { tokenBudget: pressure.thresholdTokens, minTurns: 24 });
  const latestReply = stmTurns.findLast(turn => turn.role === 'assistant');
  return {
    activity,
    conversationActivity: getConversationActivity('main', activity),
    ...(activity.activity_id === 'conversation_starters' ? { starterDraws: listStarterDraws(activity) } : {}),
    activities: listActivities(),
    llm: { ...getPublicLlmConfig(), liveProvider: openAi ? 'openai' : 'unsloth' },
    affect: {
      ...getAffectState(),
      mood: getAffectMoodLabel(),
      baseline: AFFECT_BASELINE,
    },
    pressure,
    stmTurns,
    conversationTitle: getConversationTitle('main'),
    replyPlayback: latestReply?.trace_id ? getBehaviorPlayback(latestReply.trace_id) : null,
    proposals: listProposals('pending', 25),
    facts: listActiveFacts(40),
    dreams: getRecentDreams(8),
    identityContext: getIdentityContext(),
    identityAnchors: getIdentityAnchors().immutable_charter,
    identityRevision: getLatestIdentityRevision(),
    receipts: getRecentReceipts(15),
    sleepRunning: isSleepRunning(),
    bedtime: getBedtime(),
  };
}

function broadcastBrain() {
  broadcast({
    type: 'brain_update',
    brain: getBrainSnapshot(),
  });
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function isLocalRequest(req) {
  return ['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(req.socket.remoteAddress)
    && !['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']);
}

function isLocalDeckRequest(req) {
  return isLocalRequest(req) && !req.headers.origin;
}

// Names Steve's own pages are opened by. A website that points its own domain at
// 127.0.0.1 (DNS rebinding) still arrives under its own name, so it is turned away.
const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

function hostnameOf(host) {
  try { return new URL(`http://${host}`).hostname; } catch { return ''; }
}

/** Steve's own cockpit and stage, or a local tool with no Origin: never another website open in the browser. */
function isOwnPageRequest(req) {
  if (!isLocalRequest(req) || !LOCAL_HOSTNAMES.has(hostnameOf(req.headers.host || ''))) return false;
  return !req.headers.origin || req.headers.origin === `http://${req.headers.host}`;
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  if (req.method === 'GET' && pathname === '/') {
    return serveFile(res, PUBLIC_DIR, 'index.html');
  }
  if (req.method === 'GET' && pathname === '/stage') {
    return serveFile(res, PUBLIC_DIR, 'stage.html');
  }
  if (req.method === 'GET' && pathname === '/controls') {
    return serveFile(res, PUBLIC_DIR, 'controls.html');
  }
  if (req.method === 'GET' && pathname === '/assets/Steve.vrm') {
    return serveFile(res, ROOT_DIR, 'Steve.vrm');
  }
  if (req.method === 'GET' && pathname === '/assets/girl.vrm') {
    return serveFile(res, ROOT_DIR, 'girl.vrm');
  }
  if (req.method === 'GET' && pathname.startsWith('/outfits/')) {
    return serveFile(res, OUTFITS_DIR, pathname.slice('/outfits/'.length));
  }
  if (req.method === 'GET' && pathname.startsWith('/vendor/')) {
    return serveFile(res, VENDOR_DIR, pathname.slice('/vendor/'.length));
  }
  if (req.method === 'GET' && pathname === '/api/poses') {
    return sendJson(res, 200, {
      poses: getRuntimePoses(),
      modelCatalog: getModelFacingCatalog(),
    });
  }
  if (req.method === 'GET' && pathname === '/api/reactions') {
    return sendJson(res, 200, reactionCatalog());
  }
  if (req.method === 'GET' && pathname === '/api/stage/speaking') {
    if (!isLocalDeckRequest(req)) {
      return sendJson(res, 403, { ok: false, error: 'Stream Deck speaking previews are local only.' });
    }
    // Older Stream Deck buttons may still name a reaction family from before the regroup.
    const reaction = currentReactionId(reqUrl.searchParams.get('reaction'));
    if (!APPRAISAL_FAMILIES.some(family => family.id === reaction)) {
      return sendJson(res, 400, { ok: false, error: 'Choose one of Steve’s reaction families.' });
    }
    if (chatsInProgress || performance.now() < deliveryUntil) {
      return sendJson(res, 409, { ok: false, error: 'Wait for Steve to finish his live reply.' });
    }
    if (!getPerformanceStages().length) {
      return sendJson(res, 409, { ok: false, error: 'Open Steve’s stage to preview speaking.' });
    }
    broadcast({ type: 'stage_delivery', reaction, intensity: 3, durationMs: 4200 });
    return sendJson(res, 200, { ok: true, reaction });
  }
  if (pathname === '/api/performance' && (req.method === 'POST' || req.method === 'GET')) {
    if (req.method === 'GET' && !isLocalDeckRequest(req)) {
      return sendJson(res, 403, { ok: false, error: 'Stream Deck performance keys are local only.' });
    }
    try {
      const command = req.method === 'POST' ? await readJsonBody(req) : {
        cue: reqUrl.searchParams.get('cue'),
        stop: reqUrl.searchParams.get('stop') === '1',
      };
      if (command.stop === true) {
        takeManualStageControl();
        stagePerformance.stop();
        return sendJson(res, 200, { ok: true });
      }
      const id = stagePerformance.play(command.cues ?? [{ id: command.cue, intensity: command.intensity, holdMs: command.holdMs }]);
      takeManualStageControl();
      return sendJson(res, 200, { ok: true, id });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  if (pathname.startsWith('/api/behavior')) {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Behavioral records are available locally.' });
    }
    try {
      if (req.method === 'GET' && pathname === '/api/behavior') {
        return sendJson(res, 200, { ok: true, ...listBehaviorTurns({ from: reqUrl.searchParams.get('from'), to: reqUrl.searchParams.get('to') }), feedbackTarget });
      }
      if (req.method === 'POST' && pathname === '/api/behavior/pin') {
        const { id } = await readJsonBody(req);
        const detail = id === null ? null : getBehaviorDetail(id);
        if (id !== null && !detail) return sendJson(res, 404, { ok: false, error: 'Turn not found.' });
        feedbackTarget = detail ? { id: detail.turn.id, number: detail.turn.number } : null;
        broadcastBehavior(id);
        return sendJson(res, 200, { ok: true, feedbackTarget });
      }
      if (req.method === 'GET' && pathname === '/api/behavior/quick-feedback') {
        if (!isLocalDeckRequest(req)) return sendJson(res, 403, { ok: false, error: 'Stream Deck ratings are local only.' });
        const target = feedbackTarget || latestCommittedBehaviorTurn();
        const rating = reqUrl.searchParams.get('rating');
        if (rating !== 'worked' && rating !== 'needs_work') throw new Error('Choose Fit or Miss.');
        if (!target) throw new Error('There are no committed turns to rate.');
        const saved = saveBehaviorFeedback(target.id, { ratings: { appraisal: rating } }, 'stream_deck');
        broadcastBehavior(target.id, { number: saved.number, rating });
        return sendJson(res, 200, { ok: true, ...saved });
      }
      const behaviorId = /^\/api\/behavior\/([a-f0-9-]{36})(\/(?:feedback|replay))?$/.exec(pathname);
      if (behaviorId && req.method === 'GET' && !behaviorId[2]) {
        const detail = getBehaviorDetail(behaviorId[1]);
        return sendJson(res, detail ? 200 : 404, detail ? { ok: true, ...detail, feedbackTarget } : { ok: false, error: 'Turn not found.' });
      }
      if (behaviorId?.[2] === '/feedback' && req.method === 'POST') {
        const saved = saveBehaviorFeedback(behaviorId[1], await readJsonBody(req));
        broadcastBehavior(behaviorId[1]);
        return sendJson(res, 200, { ok: true, ...saved });
      }
      if (behaviorId?.[2] === '/replay' && req.method === 'POST') {
        const { cueIndex } = await readJsonBody(req);
        const playback = getBehaviorPlayback(behaviorId[1]);
        if (!playback) return sendJson(res, 404, { ok: false, error: 'No recorded playback for this turn.' });
        const single = cueIndex !== undefined;
        const cues = playback.cues.filter(cue => cue.status === 'played' && (!single || cue.index === cueIndex));
        if (!cues.length) return sendJson(res, 400, { ok: false, error: 'Choose a cue the stage finished playing.' });
        if (chatsInProgress || impulseTimer || stagePerformance.active || performance.now() < deliveryUntil) {
          return sendJson(res, 409, { ok: false, error: 'Wait for Steve to finish the live turn or movement.' });
        }
        // A replayed sequence keeps its sentences, timed by the estimates recorded with the turn.
        const sentenceStartsMs = [];
        for (const cue of cues) if (cue.sentence) sentenceStartsMs[cue.sentence - 1] = cue.sentenceAtMs ?? 0;
        for (let i = 0; i < sentenceStartsMs.length; i++) sentenceStartsMs[i] ??= sentenceStartsMs[i - 1] ?? 0;
        const id = stagePerformance.play(cues.map(({ id, intensity, startMs, holdMs, sentence }) => ({
          id, intensity, startMs: single ? 0 : startMs, holdMs, ...(!single && sentence && { sentence }),
        })), null, single ? {} : { sentenceStartsMs });
        takeManualStageControl();
        return sendJson(res, 200, { ok: true, id });
      }
      return sendJson(res, 404, { ok: false, error: 'Behavior route not found.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  if (req.method === 'GET' && pathname === '/api/affect/history') {
    // Conversation clips ride along, so this stays on this computer like the tools controls.
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Mood history is available locally.' });
    }
    return sendJson(res, 200, { ok: true, points: listAffectHistory(Number(reqUrl.searchParams.get('limit')) || 240) });
  }
  if (pathname.startsWith('/api/tools')) {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Steve\'s tools are controlled locally.' });
    }
    try {
      if (req.method === 'GET' && pathname === '/api/tools') {
        return sendJson(res, 200, { ok: true, ...toolState(), receipts: listToolReceipts(20) });
      }
      if (req.method === 'POST' && pathname === '/api/tools/freeze') {
        const { frozen } = await readJsonBody(req);
        const state = setToolFrozen('main', Boolean(frozen));
        return sendJson(res, 200, { ok: true, ...state, receipts: listToolReceipts(20) });
      }
      if (req.method === 'POST' && pathname === '/api/tools/deck') {
        const payload = await readJsonBody(req);
        const state = applyDeckAction('main', payload);
        return sendJson(res, 200, { ok: true, ...state, receipts: listToolReceipts(20) });
      }
      if (req.method === 'POST' && pathname === '/api/tools/whimsy') {
        const payload = await readJsonBody(req);
        const state = applyWhimsyAction('main', payload);
        return sendJson(res, 200, { ok: true, ...state, receipts: listToolReceipts(20) });
      }
      if (req.method === 'POST' && pathname === '/api/tools/undo') {
        const { receiptId } = await readJsonBody(req);
        const row = getToolReceipt(receiptId);
        if (!row) return sendJson(res, 404, { ok: false, error: 'Tool receipt not found.' });
        if (row.decision !== 'ACCEPT' || !row.receipt?.result?.undo) {
          return sendJson(res, 400, { ok: false, error: 'That receipt cannot be undone.' });
        }
        const state = undoToolReceipt('main', row.id, row.receipt.result.undo);
        return sendJson(res, 200, { ok: true, ...state, receipts: listToolReceipts(20) });
      }
      return sendJson(res, 404, { ok: false, error: 'Tools route not found.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  if (req.method === 'GET' && pathname === '/api/identity') {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Identity is available locally.' });
    }
    // Past versions of the notes; Steve's startup records the same text again, so repeats are folded together.
    const versions = [];
    for (const row of getDb().prepare('SELECT id, content, created_at FROM identity_revisions WHERE generation = 2 ORDER BY id').all()) {
      if (versions.at(-1)?.content !== row.content) versions.push({ id: row.id, content: row.content, createdAt: row.created_at });
    }
    return sendJson(res, 200, {
      ok: true, charter: getIdentityAnchors().immutable_charter || [], notes: getIdentityContext(),
      versions: versions.reverse().slice(0, 20), conversationPrompt: getConversationPrompt(), lastPrompt: getLastPrompt(),
    });
  }
  const snapshotRoute = pathname.match(/^\/api\/memory\/snapshots(?:\/([A-Za-z0-9-]{1,120})(\/restore)?)?$/u);
  if (snapshotRoute) {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Memory controls are available locally.' });
    }
    try {
      const [, name, restore] = snapshotRoute;
      if (req.method === 'GET' && !name) return sendJson(res, 200, { ok: true, snapshots: listSnapshots(DATA_DIR) });
      if (req.method === 'POST' && !name) {
        const { label } = await readJsonBody(req);
        const snapshot = takeSnapshot({ dataDir: DATA_DIR, db: getDb(), label: String(label || '').trim() || 'manual' });
        return sendJson(res, 200, { ok: true, snapshot, snapshots: listSnapshots(DATA_DIR) });
      }
      if (req.method === 'DELETE' && name && !restore) {
        deleteSnapshot({ dataDir: DATA_DIR, name });
        return sendJson(res, 200, { ok: true, snapshots: listSnapshots(DATA_DIR) });
      }
      if (req.method === 'POST' && name && restore) {
        const busy = memoryBusyReason();
        if (busy) return sendJson(res, 409, { ok: false, error: `${busy} Restore when it’s finished.` });
        closeMemoryStore();
        let result;
        try {
          result = restoreSnapshot({ dataDir: DATA_DIR, name });
        } finally {
          initMemoryStore();
        }
        updateMemoryIndex();
        broadcastBrain();
        return sendJson(res, 200, { ok: true, ...result, snapshots: listSnapshots(DATA_DIR), brain: getBrainSnapshot() });
      }
      return sendJson(res, 404, { ok: false, error: 'Snapshot route not found.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  const identityReview = pathname.match(/^\/api\/identity-proposals\/([1-9][0-9]*)\/review$/u);
  if (pathname === '/api/consolidation' || pathname === '/api/consolidation/run' || pathname === '/api/bedtime' || identityReview) {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Memory controls are available locally.' });
    }
    try {
      if (req.method === 'GET' && pathname === '/api/consolidation') return sendJson(res, 200, { ok: true, ...getConsolidation() });
      if (req.method === 'POST' && pathname === '/api/bedtime') {
        const started = startBedtime();
        if (started.busy) return sendJson(res, 409, { ok: false, error: 'Steve is already asleep.' });
        return sendJson(res, 202, { ok: true, runId: started.runId, bedtime: getBedtime() });
      }
      if (req.method === 'POST' && pathname === '/api/consolidation/run') {
        // Consolidate from the Memory tab is bedtime too, early: same ritual on the cockpit and stage.
        const started = startBedtime('manual');
        if (started.busy) return sendJson(res, 409, { ok: false, error: 'Steve is already consolidating. Give it a moment.' });
        return sendJson(res, 202, { ok: true, runId: started.runId, ...getConsolidation() });
      }
      if (req.method === 'POST' && identityReview) {
        const { decision } = await readJsonBody(req);
        const result = reviewIdentityProposal(Number(identityReview[1]), decision);
        broadcastBrain();
        return sendJson(res, 200, { ok: true, ...result, ...getConsolidation(), brain: getBrainSnapshot() });
      }
      return sendJson(res, 404, { ok: false, error: 'Consolidation route not found.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  const memoryExchange = pathname.match(/^\/api\/memory\/exchanges(?:\/([1-9][0-9]*)(\/extract)?)?$/u);
  const memoryLink = pathname.match(/^\/api\/memory\/links(?:\/([1-9][0-9]*)(\/review)?)?$/u);
  const memoryMerge = pathname.match(/^\/api\/memory\/merges\/([1-9][0-9]*)\/review$/u);
  const findLinks = pathname === '/api/memory/links/find';
  const memoryRevive = pathname.match(/^\/api\/memory\/([1-9][0-9]*)\/revive$/u);
  if (pathname === '/api/memory/library' || pathname === '/api/memory/episodes' || memoryExchange || memoryLink || memoryMerge || findLinks || memoryRevive) {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Memory controls are available locally.' });
    }
    if (req.method === 'GET' && pathname === '/api/memory/library') {
      return sendJson(res, 200, { ok: true, memories: listMemoryLibrary({ includeRecallHistory: true }), recallWindow: MEMORY_RECALL_WINDOW,
        links: listMemoryLinks(), merges: listMemoryMerges(), replaced: listReplacedMemories(), findingLinks: isSuggestingLinks(), linkPass: linkPassStatus(),
        dreams: listDreamMoons(), retired: listRetiredMemories() });
    }
    if (memoryRevive) {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method unavailable.' });
      try {
        const result = reviveMemory(Number(memoryRevive[1]));
        updateMemoryIndex();
        broadcastBrain();
        return sendJson(res, 200, { ok: true, ...result });
      } catch (error) {
        return sendJson(res, 400, { ok: false, error: error.message });
      }
    }
    if (findLinks) {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method unavailable.' });
      try {
        return sendJson(res, 202, { ok: true, linkPass: startLinkPass({ onDone: () => broadcastBrain() }) });
      } catch (error) {
        return sendJson(res, 400, { ok: false, error: error.message });
      }
    }
    if (memoryMerge) {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method unavailable.' });
      try {
        const { decision } = await readJsonBody(req);
        const merge = reviewMemoryMerge(Number(memoryMerge[1]), decision);
        if (merge.merged) {
          updateMemoryIndex();
          broadcastBrain();
        }
        return sendJson(res, 200, { ok: true, merge, merges: listMemoryMerges() });
      } catch (error) {
        return sendJson(res, 400, { ok: false, error: error.message });
      }
    }
    if (memoryLink) {
      // Links are suggested by Find links & merges, after a review, or by consolidation; here you review, add or remove them.
      const [, id, review] = memoryLink;
      try {
        if (req.method === 'POST' && id && review) {
          const { decision } = await readJsonBody(req);
          const link = reviewMemoryLink(Number(id), decision);
          return sendJson(res, 200, { ok: true, link, links: listMemoryLinks() });
        }
        if (req.method === 'DELETE' && id && !review) {
          removeMemoryLink(Number(id));
          return sendJson(res, 200, { ok: true, links: listMemoryLinks() });
        }
        if (req.method === 'POST' && !id) {
          const link = addMemoryLink(await readJsonBody(req));
          return sendJson(res, 200, { ok: true, link, links: listMemoryLinks() });
        }
      } catch (error) {
        return sendJson(res, 400, { ok: false, error: error.message });
      }
      return sendJson(res, 405, { ok: false, error: 'Method unavailable.' });
    }
    if (memoryExchange) {
      const [, id, extract] = memoryExchange;
      if (req.method === 'GET' && !id) return sendJson(res, 200, { ok: true, ...listMemoryExchanges() });
      if (req.method === 'GET' && !extract) {
        const exchange = getMemoryExchange(Number(id));
        return exchange ? sendJson(res, 200, { ok: true, exchange })
          : sendJson(res, 404, { ok: false, error: 'That saved conversation was not found.' });
      }
      if (req.method === 'DELETE' && id && !extract) {
        try {
          return sendJson(res, 200, { ok: true, ...deleteMemoryExchange(Number(id)) });
        } catch (error) {
          return sendJson(res, 400, { ok: false, error: error.message });
        }
      }
      if (req.method === 'POST' && extract) {
        try {
          const result = await extractMemoryExchange(Number(id));
          if (!result.replayed) broadcastBrain();
          if (result.exchange.status === 'complete') autoConsolidate();
          return sendJson(res, result.exchange.status === 'processing' ? 202 : 200, { ok: true, ...result });
        } catch (error) {
          return sendJson(res, 400, { ok: false, error: error.message });
        }
      }
    }
    if (req.method === 'POST' && pathname === '/api/memory/episodes') {
      try {
        const { turnId, title, summary } = await readJsonBody(req);
        const memory = keepEpisode(turnId, title, summary);
        updateMemoryIndex();
        broadcastBrain();
        return sendJson(res, 200, { ok: true, memory });
      } catch (error) {
        return sendJson(res, 400, { ok: false, error: error.message });
      }
    }
    return sendJson(res, 405, { ok: false, error: 'Method unavailable.' });
  }
  if (pathname === '/api/imagination' || pathname === '/api/imagination/seed' || pathname.startsWith('/api/imagination/')) {
    try {
      if (req.method === 'GET' && pathname === '/api/imagination') {
        return sendJson(res, 200, { ok: true, ...getImaginationSnapshot() });
      }
      if (req.method === 'POST' && pathname === '/api/imagination/seed') {
        const body = await readJsonBody(req).catch(() => ({}));
        const result = await seedImaginationFromDreams({ reset: Boolean(body?.reset) });
        return sendJson(res, 200, { ok: true, ...result, ...getImaginationSnapshot() });
      }
      const anchorGet = /^\/api\/imagination\/anchors\/(\d+)$/.exec(pathname);
      if (req.method === 'GET' && anchorGet) {
        const filePath = anchorImagePath(Number(anchorGet[1]));
        if (!fsSync.existsSync(filePath)) return sendJson(res, 404, { ok: false, error: 'Anchor image not found.' });
        const bytes = await fs.readFile(filePath);
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        res.end(bytes);
        return;
      }
      if (req.method === 'POST' && pathname === '/api/imagination/flesh-out') {
        const started = startFleshOut();
        started.finished?.then(() => broadcastBrain()).catch(error => console.warn('Imagination flesh-out:', error.message));
        const { finished: _, ...status } = started;
        return sendJson(res, started.started ? 202 : 200, { ok: true, ...status, ...getImaginationSnapshot() });
      }
      if (req.method === 'POST' && pathname === '/api/imagination/paint-anchors') {
        const started = startPaintAnchors();
        started.finished?.then(() => broadcastBrain()).catch(error => console.warn('Imagination anchors:', error.message));
        const { finished: _, ...status } = started;
        return sendJson(res, started.started ? 202 : 200, { ok: true, ...status, ...getImaginationSnapshot() });
      }
      const anchorPost = /^\/api\/imagination\/nodes\/(\d+)\/anchor$/.exec(pathname);
      if (req.method === 'POST' && anchorPost) {
        const painted = await paintImaginationAnchor(Number(anchorPost[1]));
        return sendJson(res, 200, { ok: true, ...painted, ...getImaginationSnapshot() });
      }
      return sendJson(res, 404, { ok: false, error: 'Imagination route not found.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  if (req.method === 'GET' && pathname === '/api/state') {
    return sendJson(res, 200, {
      state,
      clients: getClientCounts(),
    });
  }
  if (req.method === 'GET' && pathname === '/api/pose') {
    const result = applyPose(reqUrl.searchParams.get('pose'), {
      response: reqUrl.searchParams.get('response') ?? '',
      source: reqUrl.searchParams.get('source') || 'api',
    });
    return sendJson(res, result.ok ? 200 : 400, result);
  }
  if (req.method === 'POST' && pathname === '/api/pose') {
    try {
      const body = await readJsonBody(req);
      const result = applyPose(body.pose, {
        response: body.response ?? '',
        source: body.source ?? 'api',
      });
      if (!result.ok) {
        return sendJson(res, 400, result);
      }
      return sendJson(res, 200, result);
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'GET' && pathname === '/api/brain') {
    return sendJson(res, 200, { ok: true, brain: getBrainSnapshot() });
  }
  if (req.method === 'GET' && pathname.startsWith('/api/stage-voice/')) {
    const id = /^\/api\/stage-voice\/([0-9a-f-]+)\.wav$/.exec(pathname)?.[1];
    const wav = id && stageSpeech.getClip(id);
    if (!wav) return sendJson(res, 404, { ok: false });
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store' });
    return res.end(wav);
  }
  if (req.method === 'GET' && pathname === '/api/training-exchanges') {
    return sendJson(res, 200, { ok: true, exchanges: listTrainingExchanges() });
  }
  if (pathname === '/api/daydream' || pathname.startsWith('/api/daydream/')) {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Daydreams are available locally.' });
    }
    try {
      if (req.method === 'GET' && pathname === '/api/daydream') return sendJson(res, 200, { ok: true, ...getDaydream() });
      if (req.method === 'POST' && pathname === '/api/daydream/deal') {
        const { pack } = await readJsonBody(req);
        return sendJson(res, 200, { ok: true, ...dealDaydream({ pack }) });
      }
      if (req.method === 'POST' && pathname === '/api/daydream/redraw') return sendJson(res, 200, { ok: true, ...redrawDaydreamHand() });
      if (req.method === 'POST' && pathname === '/api/daydream/play') {
        const { card } = await readJsonBody(req);
        const { done, ...state } = playDaydream(card);
        done.finally(() => broadcastBrain());
        return sendJson(res, 202, { ok: true, ...state });
      }
      return sendJson(res, 404, { ok: false, error: 'Daydream route not found.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  if (pathname === '/api/dreams' || pathname.startsWith('/api/dreams/')) {
    if (!isLocalRequest(req) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
      return sendJson(res, 403, { ok: false, error: 'Dream controls are available locally.' });
    }
    try {
      if (req.method === 'GET' && pathname === '/api/dreams') {
        return sendJson(res, 200, { ok: true, ...getDreamConsole(), ...getShowConsole(), playing: showPlayer.status() });
      }
      const makeShow = /^\/api\/dreams\/(\d+)\/show$/.exec(pathname);
      if (req.method === 'POST' && makeShow) {
        const { showId } = startShow(Number(makeShow[1]));
        return sendJson(res, 202, { ok: true, showId });
      }
      const media = /^\/api\/dreams\/shows\/(\d+)\/scene-([1-4])(?:(-detail)?\.png|\.wav)$/.exec(pathname);
      if (req.method === 'GET' && media) {
        const id = Number(media[1]), n = Number(media[2]);
        const audio = pathname.endsWith('.wav');
        const file = audio ? sceneAudioPath(id, n) : scenePicturePath(id, n, media[3] ? 'detail' : 'wide');
        if (!fsSync.existsSync(file)) return sendJson(res, 404, { ok: false, error: 'Nothing saved for that scene yet.' });
        const bytes = fsSync.readFileSync(file);
        res.writeHead(200, { 'Content-Type': audio ? 'audio/wav' : 'image/png', 'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
        return res.end(bytes);
      }
      if (req.method === 'POST' && pathname === '/api/dreams/shows/stop') {
        return sendJson(res, 200, { ok: true, stopped: showPlayer.stop('Stopped from the cockpit.') });
      }
      const show = /^\/api\/dreams\/shows\/(\d+)(?:\/(voice|play|pictures|scenes\/([1-4])\/(actions|image)(\/detail)?))?$/.exec(pathname);
      if (show) {
        const id = Number(show[1]);
        if (req.method === 'DELETE' && !show[2]) {
          if (showPlayer.status()?.showId === id) showPlayer.stop('The show was deleted.');
          deleteShow(id);
          return sendJson(res, 200, { ok: true });
        }
        if (req.method === 'POST' && show[2] === 'voice') {
          startVoice(id);
          return sendJson(res, 202, { ok: true });
        }
        if (req.method === 'POST' && show[2] === 'play') {
          if (chatsInProgress) return sendJson(res, 409, { ok: false, error: 'Wait for Steve to finish his reply.' });
          showPlayer.play(id);
          return sendJson(res, 200, { ok: true, playing: showPlayer.status() });
        }
        if (req.method === 'POST' && show[2] === 'pictures') {
          startPainting(id);
          return sendJson(res, 202, { ok: true });
        }
        if (req.method === 'POST' && show[4] === 'image') {
          startPainting(id, Number(show[3]), show[5] ? 'detail' : 'wide');
          return sendJson(res, 202, { ok: true });
        }
        if (req.method === 'POST' && show[4] === 'actions' && !show[5]) {
          return sendJson(res, 200, { ok: true, show: await redoActions(id, Number(show[3])) });
        }
      }
      return sendJson(res, 404, { ok: false, error: 'Dream route not found.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }
  if (req.method === 'POST' && (pathname === '/api/chat' || pathname === '/api/chat/clear') && !isOwnPageRequest(req)) {
    return sendJson(res, 403, { ok: false, error: 'Only Steve’s own cockpit and stage can chat with him.' });
  }
  if (req.method === 'POST' && pathname === '/api/chat/clear') {
    try {
      const { disposition, expected_turn_id } = await readJsonBody(req);
      if (chatsInProgress || isSleepRunning()) {
        return sendJson(res, 409, { ok: false, error: 'Wait for Steve to finish before clearing the exchange.' });
      }
      const result = clearActiveExchange({ disposition, expectedTurnId: expected_turn_id });
      if (!result.ok) return sendJson(res, result.conflict ? 409 : 400, result);
      stageSpeech.clear();
      deliveryUntil = 0;
      broadcast({ type: 'stage_delivery_stop' });
      broadcastBrain();
      return sendJson(res, 200, { ...result, brain: getBrainSnapshot() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || 'Could not clear the exchange.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/chat') {
    let streaming = false;
    let turnStarted = false;
    let voiceTurn = null;
    const controller = new AbortController();
    const disconnected = () => {
      if (res.writableEnded) return;
      if (turnStarted) stopStageListening();
      controller.abort();
    };
    const sendEvent = (event, data) => {
      if (!res.destroyed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    res.on('close', disconnected);
    try {
      // Room for one shared screenshot (a 1280×720 JPEG is about 200 KB as text).
      const body = await readJsonBody(req, 4 * 1024 * 1024);
      if (chatsInProgress) return sendJson(res, 409, { ok: false, error: 'Wait for Steve to finish his current reply.' });
      // Bedtime: once he's due, nothing reaches him until someone tucks him in and he wakes up.
      const sleepy = bedtimeBlockReason();
      if (sleepy) return sendJson(res, 423, { ok: false, bedtime: true, error: sleepy });
      streaming = body.stream === true;
      if (streaming) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders();
      }
      chatsInProgress++;
      showPlayer.stop('Brad started a chat turn.');
      turnStarted = true;
      const stageRevision = manualStageRevision;
      // Steve's voice follows the reply as GPT writes it, tagged with this turn's ID.
      let voiceTrace = null;
      const followVoice = event => {
        if (event.type === 'turn_started') voiceTrace = { id: event.id, attemptId: event.attemptId };
        else if (event.type === 'appraised' && voiceTrace && streamingStageLive()) voiceTurn = voiceStream.begin(voiceTrace, event);
        else if (event.type === 'dialogue') voiceTurn?.push(event.spoken ?? event.text);
      };
      const result = await runGovernedTurn({
        message: body.message,
        openingContextId: body.opening_context_id,
        retryId: body.retry_id,
        speaker: body.speaker || 'Brad',
        thinking: body.thinking,
        thinkingEffort: body.thinking_effort,
        image: body.image,
        signal: controller.signal,
        onTurnStarted: scheduleStageListening,
        // Stream from GPT when the chat is streaming or the voice can follow along; otherwise keep the plain request.
        onProgress: (streaming || (voiceEngine.state === 'ready' && streamingStageLive())) ? (event) => {
          followVoice(event);
          // `appraised` only feeds the voice; the chat stream stays as it was.
          if (streaming && event.type !== 'appraised') sendEvent(event.type, event);
        } : undefined,
        applyPoseFn: (pose, options, trace) => {
          stopStageListening();
          const overridden = stageRevision !== manualStageRevision;
          if (!overridden) applyPose(pose, options);
          else {
            state.lastResponse = options.response;
            broadcast({ type: 'state_update', reason: 'stage_settings', state });
          }
          recordBehaviorEvent(trace, 'stage_pose', { status: overridden ? 'overridden' : 'applied', pose, activePose: state.activePose });
          if (options.delivery) {
            const words = options.response.trim().split(/\s+/u).length;
            // An estimate of how long the reply takes to say. The stage follows the real audio when the
            // voice is on and uses this only when it is muted.
            const durationMs = Math.min(30000, Math.max(1100, 600 + words * 285));
            deliveryUntil = performance.now() + durationMs;
            broadcast({ type: 'stage_delivery', turnId: trace.id, ...options.delivery, durationMs });
          }
        },
        playPerformance: (cues, trace, { text } = {}) => {
          if (cues.length) {
            try {
              if (stageRevision !== manualStageRevision) throw new Error('Manual stage control took priority.');
              // Gestures land on their sentences as the stage hears them, or on estimates when the voice is off.
              stagePerformance.play(cues, trace, { text, voice: Boolean(voiceTurn && !voiceTurn.outcome) });
            } catch (error) {
              recordBehaviorEvent(trace, 'performance', { status: 'skipped', reason: error.message,
                cues: cues.map(cue => ({ ...cue, label: cue.id, status: 'skipped' })) });
            }
          }
          broadcastBehavior(trace.id);
        },
        onBrainUpdate: broadcastBrain,
      });
      if (result.ok && result.renamed) {
        try {
          applyWhimsyAction('main', { action: 'score_conversation', phrase: result.conversationTitle, reaction: result.reaction });
        } catch (error) {
          console.warn('[whimsy] could not score the conversation name:', error.message);
        }
      }
      if (result.ok && result.response) {
        if (voiceTurn) voiceTurn.finish(result.spokenResponse || result.response);
        else stageSpeech.say(result.response);
      } else {
        voiceTurn?.cancel('The turn did not finish.');
        if (result.retryable) broadcastBehavior(result.traceId);
      }
      if (streaming) {
        sendEvent('done', { ...result, brain: getBrainSnapshot() });
        return res.end();
      }
      return sendJson(res, result.ok ? 200 : 502, { ...result, brain: getBrainSnapshot() });
    } catch (err) {
      voiceTurn?.cancel(controller.signal.aborted ? 'The turn was cancelled.' : 'The turn failed.');
      if (controller.signal.aborted) return;
      if (streaming && res.headersSent) {
        sendEvent('error', { error: err.message || 'Chat request failed.' });
        return res.end();
      }
      return sendJson(res, 400, { ok: false, error: err.message || 'Invalid chat request.' });
    } finally {
      if (turnStarted) {
        stopStageListening();
        chatsInProgress--;
      }
      res.off('close', disconnected);
    }
  }
  if (req.method === 'GET' && pathname === '/api/activities') {
    return sendJson(res, 200, { ok: true, activities: listActivities(), activity: getCurrentActivity() });
  }
  if (pathname === '/api/premise-deck' || pathname === '/api/starter-deck') {
    const isQuestionDeck = pathname === '/api/starter-deck';
    const readDeck = isQuestionDeck ? getStarterDeckConfig : getPremiseDeckConfig;
    const saveDeck = isQuestionDeck ? saveStarterDeckConfig : savePremiseDeckConfig;
    if (req.method === 'GET') return sendJson(res, 200, { ok: true, ...readDeck() });
    if (req.method === 'POST') {
      try {
        const { revision, cards, deletedIds } = await readJsonBody(req);
        const result = saveDeck(revision, cards, deletedIds);
        if (result.ok && isQuestionDeck) broadcastBrain();
        return sendJson(res, result.conflict ? 409 : 200, result);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message || 'Could not save the deck.' });
      }
    }
  }
  if (req.method === 'POST' && pathname === '/api/activity') {
    try {
      const body = await readJsonBody(req);
      const activity = changeActivity({ activityId: body.activity_id, action: body.action,
        payload: body.payload, end: body.end === true, expectedContextId: body.expected_context_id });
      if (body.end === true || (activity?.activity_id === 'card_round' && body.action === 'clear_stage')) {
        broadcast({ type: 'stage_card', card: null });
      } else if (activity?.activity_id === 'card_round' && activity.context?.data?.prompt) {
        const d = activity.context.data;
        broadcast({
          type: 'stage_card',
          card: {
            round: d.round || 1,
            prompt: d.prompt,
            promptArt: d.prompt_art || null,
            played: d.played?.user || null,
          },
        });
      }
      broadcastBrain();
      return sendJson(res, 200, { ok: true, activity, brain: getBrainSnapshot() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || 'Invalid activity request.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/sleep') {
    if (chatsInProgress) return sendJson(res, 409, { ok: false, error: 'Wait for Steve to finish replying before running Sleep.' });
    const result = await runSleepCycle({ trigger: 'manual' });
    broadcastBrain();
    return sendJson(res, result.ok ? 200 : 400, { ...result, brain: getBrainSnapshot() });
  }
  if (req.method === 'POST' && pathname === '/api/ptt') {
    broadcast({ type: 'ptt_toggle', source: 'streamdeck' });
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === 'GET' && pathname === '/api/stream-deck') {
    if (!isLocalDeckRequest(req)) return sendJson(res, 403, { ok: false, error: 'Stream Deck commands are local only.' });
    try {
      const action = reqUrl.searchParams.get('action');
      if (action === 'quiet') {
        const muted = stageSpeech.getState().enabled;
        if (!stageSpeech.setMuted(muted)) return sendJson(res, 409, { ok: false, error: 'Enable Steve audio on the stage first.' });
        if (muted) showPlayer.stop('Muted from the Stream Deck.');
        return sendJson(res, 200, { ok: true, muted });
      }
      if (action !== 'draw' && action !== 'ptt') return sendJson(res, 400, { ok: false, error: 'Unknown Stream Deck command.' });
      if (action === 'draw' && (chatsInProgress || showPlayer.status())) {
        return sendJson(res, 409, { ok: false, error: 'Wait for Steve to finish before drawing.' });
      }
      const cockpit = deckCockpit?.readyState === 1 && deckCockpit.role === 'controls' ? deckCockpit
        : [...clients].findLast(client => client.role === 'controls' && client.readyState === 1);
      if (!cockpit) return sendJson(res, 409, { ok: false, error: 'Open Steve’s cockpit first.' });
      cockpit.send(JSON.stringify({ type: action === 'draw' ? 'deck_draw' : 'ptt_toggle', source: 'streamdeck' }));
      return sendJson(res, 202, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || 'Invalid Stream Deck command.' });
    }
  }
  if (req.method === 'GET' && pathname === '/api/stage') {
    if (!isLocalDeckRequest(req)) return sendJson(res, 403, { ok: false, error: 'Stream Deck camera keys are local only.' });
    const cameraPreset = reqUrl.searchParams.get('cameraPreset');
    if (!CAMERA_PRESETS.has(cameraPreset)) return sendJson(res, 400, { ok: false, error: 'Unknown camera preset.' });
    updateStageSettings({ cameraPreset });
    return sendJson(res, 200, { ok: true, stage: state.stage });
  }
  if (req.method === 'POST' && pathname === '/api/stage') {
    try {
      const body = await readJsonBody(req);
      updateStageSettings(body);
      return sendJson(res, 200, { ok: true, stage: state.stage });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'GET' && pathname === '/api/stage/sets') {
    return sendJson(res, 200, { ok: true, catalog: UW_SET_CATALOG, active: getActiveStageSet() });
  }
  if (req.method === 'POST' && pathname === '/api/stage/sets') {
    try {
      const body = await readJsonBody(req);
      const nextSet = setActiveStageSet(body.setId || body.nodeId || body.name);
      if (!nextSet) return sendJson(res, 404, { ok: false, error: 'Unknown stage set.' });
      broadcast({ type: 'stage_set', stageSet: nextSet });
      return sendJson(res, 200, { ok: true, stageSet: nextSet });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'GET' && pathname === '/api/stage/props') {
    return sendJson(res, 200, { ok: true, catalog: UW_PROP_CATALOG, active: listActiveStageProps() });
  }
  if (req.method === 'POST' && pathname === '/api/stage/props') {
    try {
      const body = await readJsonBody(req);
      const action = String(body.action || 'spawn').toLowerCase();
      if (action === 'clear') {
        clearStageProps();
        broadcast({ type: 'stage_prop', action: 'clear' });
        return sendJson(res, 200, { ok: true, active: listActiveStageProps() });
      }
      if (action === 'remove') {
        const removed = removeStageProp(body.propId || body.nodeId || body.name);
        if (!removed) return sendJson(res, 404, { ok: false, error: 'Prop is not active on stage.' });
        broadcast({ type: 'stage_prop', action: 'remove', propId: removed });
        return sendJson(res, 200, { ok: true, propId: removed, active: listActiveStageProps() });
      }
      const prop = spawnStageProp(body.propId || body.nodeId || body.name, body);
      if (!prop) return sendJson(res, 404, { ok: false, error: 'Unknown stage prop.' });
      broadcast({ type: 'stage_prop', action: 'spawn', prop });
      return sendJson(res, 200, { ok: true, prop, active: listActiveStageProps() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/proposals/review') {
    try {
      const body = await readJsonBody(req);
      const allowExtraction = isLocalRequest(req) && (!req.headers.origin || req.headers.origin === `http://${req.headers.host}`);
      const result = reviewProposal(body.id, body.decision, { allowExtraction });
      if (result.forbidden) return sendJson(res, 403, { ok: false, error: result.error });
      const indexed = result.admittedFact ? refreshMemoryIndex().catch(error => console.warn('Memory indexing:', error.message)) : null;
      broadcastBrain();
      if (result.ok && !result.replayed) linkReviewedConversation(result.proposalId, indexed);
      else if (result.ok) autoConsolidate();
      return sendJson(res, result.ok ? 200 : 400, { ...result, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/facts') {
    try {
      const body = await readJsonBody(req);
      const fact = admitFact({
        key: body.key,
        fact: body.fact,
        category: body.category || 'general',
        provenance: 'operator_confirmed',
        confidence: 1.0,
      });
      if (!fact) return sendJson(res, 400, { ok: false, error: 'Both key and fact are required.' });
      updateMemoryIndex();
      broadcastBrain();
      return sendJson(res, 200, { ok: true, fact, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/facts/supersede') {
    try {
      const body = await readJsonBody(req);
      const ok = supersedeFactById(body.id);
      broadcastBrain();
      return sendJson(res, ok ? 200 : 404, { ok, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/llm/config') {
    try {
      const body = await readJsonBody(req);
      saveLlmConfig(body);
      broadcastBrain();
      return sendJson(res, 200, { ok: true, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/llm/test') {
    try {
      const body = await readJsonBody(req);
      const result = await fetchUnslothModels(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 200, { ok: false, error: err.message || String(err), models: [] });
    }
  }

  if (req.method === 'GET') {
    const cleanRel = pathname.replace(/^\/+/, '');
    return serveFile(res, PUBLIC_DIR, cleanRel);
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method Not Allowed');
});

// The socket's first message carries his conversation, memories and identity, and a
// socket can drive the stage: browsers let any website open one, so check who's asking.
const wss = new WebSocketServer({ server, path: '/ws', verifyClient: ({ req }) => isOwnPageRequest(req) });
onWhimsyChange((whimsy) => broadcast({ type: 'whimsy_state', whimsy }));

onStageAssetChange((receipt) => {
  const verb = receipt?.claim?.verb;
  const args = receipt?.claim?.args || {};
  if (verb === 'stage_set') {
    const nextSet = setActiveStageSet(args.set_id);
    if (nextSet) {
      updateStageSettings({ background: 'room' });
      broadcast({ type: 'stage_set', stageSet: nextSet });
    }
  } else if (verb === 'stage_prop') {
    const prop = spawnStageProp(args.prop_id, { anchor: args.anchor });
    if (prop) {
      broadcast({ type: 'stage_prop', action: 'spawn', prop });
    }
  } else if (verb === 'stage_clear') {
    clearStageProps();
    broadcast({ type: 'stage_prop', action: 'clear' });
  }
});

wss.on('connection', (ws) => {
  ws.role = 'unknown';
  clients.add(ws);

  ws.send(
    JSON.stringify({
      type: 'init',
      bootId: BOOT_ID,
      poses: getRuntimePoses(),
      modelCatalog: getModelFacingCatalog(),
      reactions: reactionCatalog(),
      state,
      stageSet: getActiveStageSet(),
      stageProps: listActiveStageProps(),
      brain: getBrainSnapshot(),
      clients: getClientCounts(),
    }),
  );

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      ws.send(JSON.stringify({ type: 'error', error: 'Invalid JSON message.' }));
      return;
    }

    if (msg.type === 'hello') {
      ws.role = ['stage', 'controls', 'agent'].includes(msg.role) ? msg.role : 'unknown';
      ws.performanceReady = ws.role === 'stage' && msg.performanceReady === true;
      ws.voiceStream = ws.role === 'stage' && msg.voiceStream === true;
      ws.visible = msg.visible !== false;
      ws.embedded = ws.role === 'stage' && msg.embedded === true;
      ws.resting = false;
      if (ws.role === 'stage') syncStageRest();
      if (ws.role === 'controls' && msg.focused === true) deckCockpit = ws;
      broadcast({ type: 'presence', state });
      if (ws.role === 'controls' || ws.role === 'stage') {
        ws.send(JSON.stringify(stageSpeech.getState(ws.role === 'stage' ? ws : undefined)));
      }
      if (ws.role === 'stage' && stageListeningTurn !== null) {
        ws.send(JSON.stringify({ type: 'stage_listening', active: true, turnId: stageListeningTurn }));
      }
      if (ws.role === 'stage' || ws.role === 'controls') {
        ws.send(JSON.stringify({ type: 'whimsy_state', whimsy: toolState().whimsy }));
      }
      stagePerformance.notify();
      return;
    }

    if (msg.type === 'deck_focus' && ws.role === 'controls') {
      deckCockpit = ws;
      return;
    }

    if (msg.type === 'performance_play' && ws.role === 'controls') {
      try {
        stagePerformance.play(msg.cues);
        takeManualStageControl();
      } catch (error) {
        ws.send(JSON.stringify({ type: 'performance_error', error: error.message }));
      }
      return;
    }

    if (msg.type === 'performance_stop' && ws.role === 'controls') {
      takeManualStageControl();
      stagePerformance.stop();
      return;
    }

    if (msg.type === 'stage_mood_demo_toggle' && ws.role === 'controls') {
      broadcast({ type: 'stage_mood_demo_toggle' });
      return;
    }

    if (msg.type === 'performance_status' && ws.role === 'stage') {
      stagePerformance.report(ws, msg);
      return;
    }

    if (msg.type === 'voice_played' && ws.role === 'stage' && ws === stageSpeech.getOwner() && showPlayer.isShowTurn(msg.turnId)) {
      showPlayer.played({ turnId: msg.turnId, seq: Number(msg.seq), complete: msg.complete === true });
      return;
    }
    if (msg.type === 'voice_played' && ws.role === 'stage' && ws === stageSpeech.getOwner()) {
      voiceStream.played({ turnId: String(msg.turnId), seq: Number(msg.seq), complete: msg.complete === true });
      return;
    }

    if (msg.type === 'stage_visibility' && ws.role === 'stage') {
      ws.visible = msg.visible !== false;
      return;
    }

    if (msg.type === 'stage_voice') {
      // One trigger (Brad, 2026-12-10): the stage's Mute Steve button and the cockpit's Stage Voice button both
      // mute and unmute the same voice. A stage only lets go of the voice when its playback fails (`release`).
      if (ws.role === 'stage' && msg.mode === 'claim') {
        stageSpeech.setEnabled(ws, true, { claim: true });
      } else if (ws.role === 'stage' && msg.mode === 'mute') {
        if (ws === stageSpeech.getOwner()) stageSpeech.setMuted(true);
      } else if (ws.role === 'stage' && msg.enabled === true) {
        stageSpeech.setEnabled(ws, true);
      } else if (ws.role === 'stage') {
        // Anything else that turns a stage's voice off lets go of it, never mutes. A stage tab still running older
        // code sends a bare `enabled: false` when its playback hiccups, and that muted Steve for everyone (2026-12-10).
        stageSpeech.setEnabled(ws, false);
      } else if (ws.role === 'controls') {
        stageSpeech.setMuted(msg.enabled !== true);
      }
      return;
    }

    if (msg.type === 'set_pose') {
      const result = applyPose(msg.pose, {
        response: msg.response ?? '',
        source: msg.source ?? (ws.role === 'agent' ? 'ai' : 'human'),
      });
      if (!result.ok) {
        ws.send(JSON.stringify({ type: 'error', error: result.error }));
      }
      return;
    }

    if (msg.type === 'reset_neutral') {
      applyPose('neutral', { source: msg.source ?? 'human-reset' });
      return;
    }

    if (msg.type === 'set_stage') {
      updateStageSettings(msg.patch);
      return;
    }
    if (msg.type === 'cast_stage') {
      const actorId = typeof msg.actorId === 'string' && msg.actorId.trim() ? msg.actorId.trim() : 'guest';
      const action = msg.action;
      if (action === 'spawn') {
        broadcast({
          type: 'cast_avatar',
          actorId,
          url: msg.url || '/assets/girl.vrm',
          position: msg.position || null,
          style: msg.style || null,
        });
      } else if (action === 'style') {
        broadcast({ type: 'cast_style', actorId, style: msg.style || {} });
      } else if (action === 'clear') {
        broadcast({ type: 'cast_avatar', actorId, url: null });
      }
      return;
    }
    if (msg.type === 'guest_stage') {
      const action = msg.action;
      if (action === 'spawn') {
        broadcast({ type: 'guest_avatar', url: msg.url || '/outfits/Steve_Crimson_Boss.vrm', style: msg.style || null });
      } else if (action === 'style') {
        broadcast({ type: 'guest_style', style: msg.style || {} });
      } else if (action === 'clear') {
        broadcast({ type: 'guest_avatar', url: null });
      } else {
        const makeHeadCue = (id, label, yaw) => ({
          index: 0, id, label, lane: 'head', regions: ['head'],
          startMs: 0, durationMs: 1400, intensity: 1,
          motion: { bones: { head: [0, yaw, 0], neck: [0, yaw * 0.35, 0] } },
        });
        const nowId = Date.now();
        if (action === 'move_steve' || action === 'move_both') {
          broadcast({ type: 'performance_play', id: `steve-test-${nowId}`, cues: [makeHeadCue('head_left', 'Head left', 26)] });
        }
        if (action === 'move_guest' || action === 'move_both') {
          broadcast({ type: 'guest_performance', id: `guest-test-${nowId}`, cues: [makeHeadCue('head_right', 'Head right', -26)] });
        }
      }
      return;
    }

    if (msg.type === 'trigger_burst') {
      broadcast({
        type: 'vfx_burst',
        kind: typeof msg.kind === 'string' ? msg.kind : 'fireworks',
      });
      return;
    }
  });

  ws.on('close', () => {
    if (ws === deckCockpit) deckCockpit = null;
    stageSpeech.disconnect(ws);
    clients.delete(ws);
    if (ws.role === 'stage') stagePerformance.disconnect(ws);
    if (ws.role === 'stage') syncStageRest();
    broadcast({ type: 'presence', state });
  });
});

server.listen(PORT, HOST, () => {
  const baseUrl = `http://${HOST}:${PORT}`;
  console.log(`Steve VTuber server listening at ${baseUrl}`);
  console.log(`  Stage (StreamYard tab): ${baseUrl}/stage`);
  console.log(`  Operator Controls:      ${baseUrl}/controls`);
});
