import { readSseEvents } from './sse.js';
import { PerformanceControls } from './performance-controls.js';
import { SteveSidebar } from './steve-sidebar.js';
import { StarterControls } from './starter-controls.js';
import { BehaviorControls } from './behavior-controls.js';
import { DreamControls } from './dream-controls.js';
import { RecallPanel } from './recall-panel.js';
import { ReactionsCard } from './reactions-card.js';
import { MemoryGraph, memoryLabel } from './memory-graph.js';
import { appendMemoryEvidence, MemoryConversations } from './memory-conversations.js';
import { ConsolidationPanel } from './consolidation-panel.js';
import { SnapshotsPanel } from './memory-snapshots.js';
import { IdentityPanel } from './identity-panel.js';
import { burstFrom, feelingOf, fireworks, initSparkle, sendToSky, setSparkleLevel, sparkleLevel } from './sparkle.js';

initSparkle();
const SPARKLE_HELP = {
  off: 'No glitter or motion. Everything still works the same.',
  cozy: 'Drifting stars, a glitter trail behind your cursor, little bursts when Steve replies, and some wiggle.',
  max: 'All of it, bigger, with an extra-thick glitter trail.',
};
const sparkleButtons = document.querySelectorAll('[data-sparkle-level]');
function renderSparkleLevel() {
  const current = sparkleLevel();
  for (const button of sparkleButtons) {
    const active = button.dataset.sparkleLevel === current;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  document.getElementById('sparkle-level-help').textContent = SPARKLE_HELP[current];
}
for (const button of sparkleButtons) {
  button.addEventListener('click', () => {
    setSparkleLevel(button.dataset.sparkleLevel);
    renderSparkleLevel();
    burstFrom(button, { count: 16 });
  });
}
renderSparkleLevel();

const connDot = document.getElementById('conn-dot');
const connText = document.getElementById('conn-text');
const stageCount = document.getElementById('stage-count');
const activePoseLabel = document.getElementById('active-pose-label');
const moodPill = document.getElementById('mood-pill');
const pressurePill = document.getElementById('pressure-pill');

const poseGrid = document.getElementById('pose-grid');
const burstBtn = document.getElementById('burst-btn');
const resetBtn = document.getElementById('reset-btn');

// Chat
const chatLog = document.getElementById('chat-log');
const chatScroll = document.getElementById('chat-scroll');
const chatStatus = document.getElementById('chat-status');
const chatError = document.getElementById('chat-error');
const speakerInput = document.getElementById('speaker-input');
const chatInput = document.getElementById('chat-input');
const pttBtn = document.getElementById('ptt-btn');
const sendChatBtn = document.getElementById('send-chat-btn');
const saveExchange = document.getElementById('save-exchange');
const binExchange = document.getElementById('bin-exchange');
const activityLabel = document.getElementById('activity-label');
const starterError = document.getElementById('starter-error');
let activityBusy = false;
let clearBusy = false;
const thinkingToggle = document.getElementById('toggle-thinking');
const thinkingPanel = document.getElementById('thinking-panel');
const thinkingSummary = document.getElementById('thinking-summary');
const thinkingText = document.getElementById('thinking-text');
const chatLive = document.getElementById('chat-live');
const liveUserBubble = document.getElementById('live-user-bubble');
const liveUser = document.getElementById('live-user');
const liveUserLabel = document.getElementById('live-user-label');
const liveLabel = document.getElementById('live-label');
const liveDialogue = document.getElementById('live-dialogue');

// Stage & LLM
const llmStatus = document.getElementById('llm-status');
const liveModelStatus = document.getElementById('live-model-status');
const llmBaseUrl = document.getElementById('llm-base-url');
const llmApiKey = document.getElementById('llm-api-key');
const llmModel = document.getElementById('llm-model');
const llmThreshold = document.getElementById('llm-threshold');
const toggleAutoSleep = document.getElementById('toggle-autosleep');
const detectedModelsRow = document.getElementById('detected-models-row');
const testLlmBtn = document.getElementById('test-llm-btn');
const saveLlmBtn = document.getElementById('save-llm-btn');

const toggleBlink = document.getElementById('toggle-blink');
const toggleIdle = document.getElementById('toggle-idle');
const toggleVfx = document.getElementById('toggle-vfx');
const toggleCaption = document.getElementById('toggle-caption');
const toggleChatOverlay = document.getElementById('toggle-chat-overlay');

// Memory and identity
const pressureDetail = document.getElementById('pressure-detail');
const pressureFill = document.getElementById('pressure-fill');
const sleepStatus = document.getElementById('sleep-status');
const sleepBtn = document.getElementById('sleep-btn');
const proposalCount = document.getElementById('proposal-count');
const navProposalBadge = document.getElementById('nav-proposal-badge');
const proposalsList = document.getElementById('proposals-list');
const factsCount = document.getElementById('facts-count');
const identityDossier = document.getElementById('identity-dossier');
const identityAnchors = document.getElementById('identity-anchors');
const identityEvidence = document.getElementById('identity-evidence');
const memoryFilters = document.getElementById('memory-filters');
const memoryStatus = document.getElementById('memory-status');
const libraryFilter = Object.fromEntries(['search', 'date', 'reaction', 'activity', 'about', 'kind'].map(key => [key, document.getElementById(`memory-${key}`)]));
let library = [];
let libraryRequest = 0;
let recallWindow;
let memoryLinks = { links: [], replaced: [], findingLinks: false };

// Affect & Receipts
const affectMoodLabel = document.getElementById('affect-mood-label');
const affValence = document.getElementById('aff-valence');
const affArousal = document.getElementById('aff-arousal');
const affIrritation = document.getElementById('aff-irritation');
const receiptsList = document.getElementById('receipts-list');
const historyList = document.getElementById('history-list');
const aiJsonInput = document.getElementById('ai-json');
const aiError = document.getElementById('ai-error');
const sendAiBtn = document.getElementById('send-ai-btn');

let ws = null;
let poses = {};
let poseOrder = [];
let currentState = null;
let currentBrain = null;
let llmFormInitialized = false;
let chatInFlight = false;
let preferencesBusy = false;
let thinkingDraft = '';
let dialogueDraft = '';
let previewFrame = null;

function syncChatAvailability() {
  sendChatBtn.disabled = chatInFlight || preferencesBusy || activityBusy || clearBusy;
  saveExchange.disabled = binExchange.disabled = sendChatBtn.disabled || !currentBrain?.stmTurns?.length || Boolean(currentBrain.sleepRunning);
  chatInput.disabled = chatInFlight;
  thinkingToggle.disabled = chatInFlight || preferencesBusy;
  sleepBtn.disabled = chatInFlight || Boolean(currentBrain?.sleepRunning);
  starterControls.setBusy(chatInFlight || preferencesBusy || activityBusy || clearBusy);
}

function flushPreview() {
  const atBottom = isChatAtBottom();
  if (previewFrame !== null) cancelAnimationFrame(previewFrame);
  previewFrame = null;
  liveDialogue.textContent = dialogueDraft;
  thinkingText.textContent = thinkingDraft;
  thinkingText.scrollTop = thinkingText.scrollHeight;
  if (atBottom) scrollToLatest();
}

function isChatAtBottom() {
  return chatScroll.scrollHeight - chatScroll.clientHeight - chatScroll.scrollTop < 36;
}

function scrollToLatest() {
  chatScroll.scrollTop = chatScroll.scrollHeight;
}

function schedulePreview() {
  if (previewFrame === null) previewFrame = requestAnimationFrame(flushPreview);
}

function sendWs(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

const performanceControls = new PerformanceControls(document, sendWs);
const starterControls = new StarterControls(document, {
  changeActivity,
  ask: openingContextId => sendChat({ openingContextId }),
});

function triggerPose(poseId) {
  sendWs({ type: 'set_pose', pose: poseId, source: 'human' });
}

const workspace = document.getElementById('workspace');
const conversation = document.getElementById('conversation');
const startersPanel = document.getElementById('starters-panel');
const memoryPanel = document.getElementById('memory-panel');
const reactionsPanel = document.getElementById('reactions-panel');
const behaviorPanel = document.getElementById('behavior-panel');
const dreamsPanel = document.getElementById('dreams-panel');
const behavior = new BehaviorControls(document, () => showView('chat'));
const dreams = new DreamControls(document);
const recallPanel = new RecallPanel(document);
const reactionsCard = new ReactionsCard(document, { onSelect: turn => recallPanel.show(turn) });
const memoryGraph = new MemoryGraph(document, {
  renderDetails: renderMemoryDetails,
  reload: () => reloadMemory(),
});
// A review can start a consolidation run on its own, so the Consolidation card checks in after each one.
const memoryConversations = new MemoryConversations(document, {
  activityLabel: memoryActivityLabel,
  onDecision: brain => { renderBrain(brain); consolidation.load(); },
});
// A finished run leaves suggestions in conversations, links on the map, and maybe a new identity proposal.
const consolidation = new ConsolidationPanel(document, {
  onFinished: () => {
    // A finished run gets a shower of stars over the map, or over the consolidation card.
    const sky = document.getElementById('memory-sky');
    fireworks(sky && !sky.closest('[hidden]') ? sky : document.querySelector('.consolidate-card') || document.body);
    memoryConversations.load();
    dreams.load();
    snapshots.load();
  },
  onIdentityReviewed: brain => { if (brain) renderBrain(brain); identity.load(); },
  // The Identity tab shows a badge while an identity update waits for review.
  onState: state => { navIdentityBadge.hidden = !state.pendingIdentity; },
});
const identity = new IdentityPanel(document);
const identityPanel = document.getElementById('identity-panel');
const navIdentityBadge = document.getElementById('nav-identity-badge');
consolidation.load(); // Light the Identity badge on startup if an update is waiting.
// A restore swaps out everything Steve remembers, so every memory view reloads.
const snapshots = new SnapshotsPanel(document, {
  onRestored: brain => {
    if (brain) renderBrain(brain);
    reloadMemory();
    memoryConversations.load();
    consolidation.load();
    dreams.load();
  },
});
// Cards that fold down to their heading. The choice is remembered.
const collapseKey = id => `steve.collapsed.${id}`;
function setCollapsed(id, collapsed) {
  const card = document.getElementById(id);
  const button = document.querySelector(`[data-collapse="${id}"]`);
  if (!card || !button) return;
  card.dataset.collapsed = String(collapsed);
  button.setAttribute('aria-expanded', String(!collapsed));
  button.title = collapsed ? 'Expand' : 'Collapse';
  try { localStorage.setItem(collapseKey(id), collapsed ? '1' : '0'); } catch {}
}
for (const button of document.querySelectorAll('[data-collapse]')) {
  const id = button.dataset.collapse;
  let saved = null;
  try { saved = localStorage.getItem(collapseKey(id)); } catch {}
  setCollapsed(id, saved === '1');
  button.addEventListener('click', () => setCollapsed(id, document.getElementById(id).dataset.collapsed !== 'true'));
}
const expandCard = id => setCollapsed(id, false);

const steveSidebar = new SteveSidebar(document, id => behavior.openDetail(id));
const settingsPanel = document.getElementById('settings-panel');
const stageSettings = document.getElementById('stage-settings');
const viewButtons = document.querySelectorAll('.view-btn');

function showView(view) {
  const atBottom = conversation.hidden || isChatAtBottom();
  workspace.dataset.view = view;
  conversation.hidden = view !== 'chat';
  memoryPanel.hidden = view !== 'memory';
  identityPanel.hidden = view !== 'identity';
  identity.setVisible(view === 'identity');
  reactionsPanel.hidden = view !== 'reactions';
  behaviorPanel.hidden = view !== 'behavior';
  behavior.setVisible(view === 'behavior');
  memoryConversations.setVisible(view === 'memory');
  consolidation.setVisible(view === 'memory' || view === 'identity');
  snapshots.setVisible(view === 'memory');
  memoryGraph.setVisible(view === 'memory');
  dreamsPanel.hidden = view !== 'dreams';
  settingsPanel.hidden = view !== 'settings';
  startersPanel.hidden = view !== 'starters';
  for (const button of viewButtons) {
    const active = button.dataset.view === view;
    // A newly picked tab bounces and throws a few stars.
    if (active && !button.classList.contains('active')) {
      button.classList.add('just-picked');
      button.addEventListener('animationend', () => button.classList.remove('just-picked'), { once: true });
      burstFrom(button, { count: 8, speed: 110, size: 4 });
    }
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (atBottom && !conversation.hidden) scrollToLatest();
  if (view === 'memory') reloadMemory();
  if (view === 'dreams') dreams.load();
}

memoryFilters.addEventListener('input', () => renderMemoryLibrary());
memoryFilters.addEventListener('submit', event => event.preventDefault());
proposalCount.addEventListener('click', event => {
  event.preventDefault();
  // Suggestions from conversations are reviewed in that conversation; anything else waits in the box below.
  if (currentBrain?.proposals?.some(p => p.extraction_id)) {
    expandCard('memory-conversations');
    return memoryConversations.openNextReview();
  }
  const review = document.getElementById('memory-proposals');
  review.open = true;
  review.querySelector('summary').focus();
});

for (const button of viewButtons) {
  button.addEventListener('click', () => showView(button.dataset.view));
}
for (const button of document.querySelectorAll('[data-open-starters], [data-open-chat]')) {
  button.addEventListener('click', () => showView(button.hasAttribute('data-open-starters') ? 'starters' : 'chat'));
}

function renderPoses() {
  poseGrid.innerHTML = '';
  poseOrder = Object.keys(poses);

  poseOrder.forEach((id, index) => {
    const def = poses[id];
    const btn = document.createElement('button');
    btn.className = 'pose-btn';
    btn.dataset.poseId = id;

    const top = document.createElement('div');
    top.className = 'pose-top';
    const name = document.createElement('span');
    name.className = 'pose-name';
    name.textContent = def.label || id;
    top.appendChild(name);

    if (index < 9) {
      const key = document.createElement('span');
      key.className = 'pose-key';
      key.textContent = String(index + 1);
      top.appendChild(key);
    }

    const desc = document.createElement('div');
    desc.className = 'pose-desc';
    desc.textContent = def.description || '';

    const meta = document.createElement('div');
    meta.className = 'pose-meta';
    const lc = document.createElement('span');
    lc.className = def.lifecycle === 'impulse' ? 'tag impulse' : 'tag';
    lc.textContent =
      def.lifecycle === 'impulse' ? `impulse · ${((def.durationMs || 2400) / 1000).toFixed(1)}s` : 'sticky';
    meta.appendChild(lc);

    if (def.vrmaAvailable) {
      const vt = document.createElement('span');
      vt.className = 'tag vrma';
      vt.textContent = 'vrma';
      meta.appendChild(vt);
    }

    btn.append(top, desc, meta);
    btn.addEventListener('click', () => triggerPose(id));
    poseGrid.appendChild(btn);
  });

  syncActivePoseHighlight();
}

function syncActivePoseHighlight() {
  if (!currentState) return;
  for (const btn of poseGrid.querySelectorAll('.pose-btn')) {
    btn.classList.toggle('active', btn.dataset.poseId === currentState.activePose);
  }
}

function renderHistory(items) {
  historyList.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'item-row';

    const top = document.createElement('div');
    top.className = 'item-top';

    const left = document.createElement('span');
    const fromEl = document.createElement('strong');
    fromEl.textContent = String(item.from ?? '');
    const toEl = document.createElement('strong');
    toEl.textContent = String(item.to ?? '');
    const meta = document.createElement('span');
    meta.className = 'muted';
    const interrupted = item.interrupted ? ' · interrupted' : '';
    meta.textContent = ` (${String(item.source ?? '')}${interrupted})`;
    left.append(fromEl, document.createTextNode(' → '), toEl, meta);

    const right = document.createElement('span');
    right.className = 'muted';
    right.textContent = item.timestamp ? new Date(item.timestamp).toLocaleTimeString() : '';

    top.append(left, right);
    row.appendChild(top);
    historyList.appendChild(row);
  }
}

function renderState(state, clients) {
  currentState = state;

  if (clients) {
    stageCount.textContent = String(clients.stages ?? 0);
  }
  if (!state) return;

  activePoseLabel.textContent = state.activePose;
  syncActivePoseHighlight();

  if (state.stage) {
    for (const btn of document.querySelectorAll('[data-bg]')) {
      btn.classList.toggle('active', btn.dataset.bg === state.stage.background);
    }
    for (const btn of document.querySelectorAll('[data-cam]')) {
      btn.classList.toggle('active', btn.dataset.cam === state.stage.cameraPreset);
    }
    toggleBlink.checked = Boolean(state.stage.autoBlink);
    toggleIdle.checked = Boolean(state.stage.idleMotion);
    toggleVfx.checked = state.stage.effectsEnabled !== false;
    toggleCaption.checked = Boolean(state.stage.showCaption);
    toggleChatOverlay.checked = Boolean(state.stage.showChatOverlay);
  }

  renderHistory(state.history || []);
}

function renderChat(turns = []) {
  const atBottom = isChatAtBottom();
  chatLog.innerHTML = '';
  const visibleTurns = turns.filter(turn => !(turn.role === 'system'
    && ['conversation_starters', 'premise_deck'].includes(turn.activity_id || turn.activity?.activity_id)));
  if (!visibleTurns.length) {
    const empty = document.createElement('div');
    empty.className = 'chat-empty cute-empty';
    empty.textContent = 'Say hey to Steve. He’s been waiting.';
    chatLog.appendChild(empty);
    return;
  }

  for (const t of visibleTurns) {
    const bubble = document.createElement('div');
    const isEvent = t.role === 'system';
    bubble.className = `chat-bubble ${isEvent ? 'event' : t.role === 'assistant' ? 'assistant' : 'user'}`;

    const head = document.createElement('div');
    head.className = 'chat-head';
    const who = document.createElement('strong');
    const activityName = t.activity?.label || 'Activity unknown';
    who.textContent = isEvent ? activityName : t.role === 'assistant' ? 'Steve' : 'You';
    who.title = t.role === 'assistant' ? `${activityName} · Reply pose: ${t.pose || 'neutral'}` : activityName;
    const ts = document.createElement('span');
    ts.textContent = t.created_at ? new Date(t.created_at).toLocaleTimeString() : '';
    head.append(who, ts);
    if (t.role === 'assistant' && t.trace_id) {
      const inspect = document.createElement('button');
      inspect.type = 'button';
      inspect.className = 'turn-inspect';
      inspect.textContent = t.trace_reaction || 'Turn details';
      if (t.trace_reaction) inspect.dataset.feeling = feelingOf(t.trace_reaction);
      inspect.setAttribute('aria-label', `Inspect turn ${t.trace_number}${t.trace_reaction ? `, ${t.trace_reaction}` : ''}`);
      inspect.addEventListener('click', () => behavior.openDetail(t.trace_id));
      const recallButton = document.createElement('button');
      recallButton.type = 'button';
      recallButton.className = 'turn-inspect turn-recall';
      recallButton.textContent = 'Recall';
      recallButton.setAttribute('aria-label', `Show recall for turn ${t.trace_number}`);
      recallButton.addEventListener('click', () => recallPanel.show({ id: t.trace_id, number: t.trace_number }));
      head.append(recallButton, inspect);
    }

    const body = document.createElement('div');
    body.className = 'chat-body';
    body.textContent = String(t.content || '');

    bubble.append(head, body);
    chatLog.appendChild(bubble);
  }
  if (atBottom) scrollToLatest();
}

function renderProposals(items = []) {
  proposalCount.textContent = `${items.length} pending`;
  if (navProposalBadge) {
    navProposalBadge.hidden = items.length === 0;
    navProposalBadge.textContent = String(items.length);
    navProposalBadge.title = `${items.length} pending memory proposal${items.length === 1 ? '' : 's'}`;
  }
  proposalsList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'memory-empty cute-empty';
    empty.textContent = 'All caught up. No memories waiting for you.';
    proposalsList.appendChild(empty);
    return;
  }

  for (const p of items) {
    const row = document.createElement('div');
    row.className = 'item-row memory-item proposal-item';

    const top = document.createElement('div');
    top.className = 'item-top';
    const key = document.createElement('span');
    key.className = 'memory-key-badge memory-key-badge--pink';
    key.textContent = p.proposed_key;
    const prov = document.createElement('span');
    prov.className = 'memory-meta-tag';
    prov.textContent = `${p.category} · ${p.provenance}`;
    top.append(key, prov);

    const fact = document.createElement('div');
    fact.className = 'memory-item-body';
    fact.textContent = p.fact;

    const actions = document.createElement('div');
    actions.className = 'row memory-item-actions';
    const approveBtn = document.createElement('button');
    approveBtn.className = 'btn sm primary';
    approveBtn.textContent = 'Approve';
    approveBtn.addEventListener('click', () => {
      sendToSky(approveBtn);
      reviewProposal(p.id, 'approved');
    });

    const rejectBtn = document.createElement('button');
    rejectBtn.className = 'btn sm quiet';
    rejectBtn.textContent = 'Reject';
    rejectBtn.addEventListener('click', () => reviewProposal(p.id, 'rejected'));

    if (p.extraction_id) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'btn sm quiet';
      open.textContent = `Open conversation #${p.extraction_id}`;
      open.addEventListener('click', () => { expandCard('memory-conversations'); memoryConversations.open(p.extraction_id); });
      actions.append(open);
    } else {
      actions.append(approveBtn, rejectBtn);
    }
    row.append(top, fact);
    if (p.rationale) {
      const rat = document.createElement('div');
      rat.className = 'memory-rationale';
      rat.textContent = `Why: ${p.rationale}`;
      row.append(rat);
    }
    const lineage = document.createElement('p');
    lineage.className = 'subtext memory-record-meta';
    lineage.textContent = memoryLineage(p, true);
    row.append(lineage);
    row.append(actions);
    proposalsList.appendChild(row);
  }
}

function memoryLineage(row, includeTurns = false) {
  const ids = Array.isArray(row.source_turn_ids) ? row.source_turn_ids : JSON.parse(row.source_turn_ids || '[]');
  const scope = {
    turns: 'Cited turns', consolidation_batch: 'Whole consolidation batch',
    cumulative_consolidation: 'Consolidation history', mixed_sources: 'Mixed source records',
    operator: 'Operator entry', legacy_unknown: 'Source unavailable',
  }[row.source_scope];
  const activities = [...new Set((row.activity_refs || []).map(ref => memoryActivityLabel(ref.activity_id)))];
  return [scope, ids.length ? `${ids.length} source message${ids.length === 1 ? '' : 's'}` : '', ...activities,
    includeTurns && ids.length ? `Message IDs ${ids.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Source unavailable';
}

async function reloadMemory() {
  const version = ++libraryRequest;
  try {
    const response = await fetch('/api/memory/library');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not open the memory library.');
    if (version !== libraryRequest) return;
    library = data.memories;
    recallWindow = data.recallWindow;
    memoryLinks = { links: data.links || [], replaced: data.replaced || [], findingLinks: Boolean(data.findingLinks) };
    const aboutSteve = library.filter(item => item.about === 'steve').length;
    factsCount.textContent = `${library.length - aboutSteve} about you · ${aboutSteve} about Steve`;
    for (const [key, options] of [
      ['reaction', [...new Set(library.flatMap(item => item.reactions))].sort().map(id => [id, memoryLabel(id)])],
      ['activity', [...new Set(library.flatMap(item => item.activity_refs.map(ref => ref.activity_id)))].sort().map(id => [id, memoryActivityLabel(id)])],
    ]) {
      const control = libraryFilter[key];
      const selected = control.value;
      control.innerHTML = '';
      for (const [id, label] of [['', 'All'], ...options]) {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = label;
        control.append(option);
      }
      control.value = options.some(([id]) => id === selected) ? selected : '';
    }
    renderMemoryLibrary();
  } catch (error) {
    if (version === libraryRequest) memoryStatus.textContent = error.message;
  }
}

function memoryActivityLabel(id) {
  return currentBrain?.activities?.find(activity => activity.id === id)?.label || memoryLabel(id);
}

function renderMemoryLibrary() {
  const filters = Object.fromEntries(Object.entries(libraryFilter).map(([key, field]) => [key, field.value]));
  const words = filters.search.toLowerCase().trim().split(/\s+/u);
  const items = library.filter(item => {
    const searchable = [item.fact, item.key.replaceAll('_', ' '), item.category, ...item.keywords].join(' ').toLowerCase();
    return words.every(word => searchable.includes(word))
      && (!filters.date || new Date(item.date).toLocaleDateString('sv-SE') === filters.date)
      && (!filters.reaction || item.reactions.includes(filters.reaction))
      && (!filters.activity || item.activity_refs.some(ref => ref.activity_id === filters.activity))
      && (!filters.about || item.about === filters.about)
      && (!filters.kind || item.kind === filters.kind);
  });
  memoryGraph.setLibrary({ items, all: library, recallWindow, ...memoryLinks });
}

function memoryInspectorText(parent, tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  parent.append(el);
}

// The detail half of a memory's popup on the map: where it came from and how it's been used.
function renderMemoryDetails(inspector, memory, windowSize) {
  memoryInspectorText(inspector, 'p', `${memoryLabel(memory.kind)} · ${new Date(memory.date).toLocaleDateString()} · ${memoryLabel(memory.provenance)}`, 'subtext');
  memoryInspectorText(inspector, 'p', memoryLineage(memory), 'subtext');
  if (!memory.recallEligible) memoryInspectorText(inspector, 'p', 'Source exchange unavailable for recall.', 'subtext');
  if (memory.reactions.length) memoryInspectorText(inspector, 'p', `Reactions · ${memory.reactions.map(memoryLabel).join(', ')}`, 'subtext');
  if (memory.keywords.length) memoryInspectorText(inspector, 'p', `Search keywords · ${memory.keywords.join(', ')}`, 'subtext');
  appendMemoryEvidence(document, inspector, memory.evidence || [], memoryActivityLabel);

  if (memory.sources.length) {
    memoryInspectorText(inspector, 'h4', 'Source turns');
    for (const turn of memory.sources) addMemoryTurn(inspector, turn, 'source');
  }
  const recalls = memory.recallHistory || [];
  if (windowSize) memoryInspectorText(inspector, 'h4', `Recall · ${recalls.length} in the last ${windowSize} turns`);
  for (const turn of recalls) addMemoryTurn(inspector, turn, 'recall');

  const actions = document.createElement('div');
  actions.className = 'row memory-inspector-actions';
  const retire = document.createElement('button');
  retire.className = 'btn sm quiet';
  retire.textContent = 'Retire';
  retire.addEventListener('click', () => supersedeFact(memory.id));
  actions.append(retire);
  inspector.append(actions);
}

function addMemoryTurn(inspector, turn, kind) {
  const open = document.createElement('button');
  open.className = 'memory-inspector-link';
  open.dataset.edge = kind;
  open.textContent = `Turn #${turn.number}`;
  if (kind === 'recall') {
    const details = [
      turn.bucket && `${memoryLabel(turn.bucket)} match`,
      turn.matches ? `${turn.matches} shared word${turn.matches === 1 ? '' : 's'}` : '',
      turn.keywordMatches ? `${turn.keywordMatches} keyword match${turn.keywordMatches === 1 ? '' : 'es'}` : '',
      Number.isFinite(turn.similarity) ? `Similarity ${turn.similarity.toFixed(2)}` : '',
    ].filter(Boolean);
    if (details.length) memoryInspectorText(open, 'span', details.join(' · '), 'subtext');
  }
  open.addEventListener('click', () => behavior.openDetail(turn.id));
  inspector.append(open);
}

function renderIdentityDossier(markdown = '') {
  if (!identityDossier) return;
  identityDossier.innerHTML = '';
  const raw = String(markdown || '').trim();
  if (!raw || raw.endsWith('- No sleep-cycle notes yet.')) {
    const empty = document.createElement('div');
    empty.className = 'memory-empty cute-empty';
    empty.textContent = 'No learned notes yet. He’s still figuring himself out.';
    identityDossier.appendChild(empty);
    return;
  }

  const sections = [];
  let current = { heading: 'Notes', lines: [] };
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      if (current.lines.length) sections.push(current);
      current = { heading: headingMatch[1], lines: [] };
    } else {
      current.lines.push(trimmed.replace(/^[-*]\s+/, ''));
    }
  }
  if (current.lines.length) sections.push(current);

  for (const sec of sections) {
    const card = document.createElement('div');
    card.className = 'identity-section';
    const h = document.createElement('div');
    h.className = 'identity-section-title';
    h.textContent = sec.heading;
    card.appendChild(h);
    for (const item of sec.lines) {
      const p = document.createElement('div');
      p.className = 'identity-line';
      p.textContent = item;
      card.appendChild(p);
    }
    identityDossier.appendChild(card);
  }
}

function renderReceipts(items = []) {
  receiptsList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'No governance receipts yet.';
    receiptsList.appendChild(empty);
    return;
  }

  for (const r of items) {
    const row = document.createElement('div');
    row.className = 'item-row';
    const top = document.createElement('div');
    top.className = 'item-top';

    const title = document.createElement('strong');
    if (r.kind === 'sleep_cycle') {
      title.textContent = `SLEEP (${r.mode}) · ${r.consolidatedTurns} turns`;
    } else {
      const modeTag = `${r.activity?.label || 'Activity unknown'} · `;
      title.textContent = `${modeTag}${r.gateDecision || 'ACCEPT'} · ${r.proposedPose ?? 'none'} → ${r.committedPose}`;
    }

    const ts = document.createElement('span');
    ts.className = 'muted';
    ts.textContent = r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : '';
    top.append(title, ts);

    const detail = document.createElement('div');
    detail.className = 'muted';
    detail.textContent =
      r.kind === 'sleep_cycle'
        ? `Dream: ${r.dreamFile} · Staged: ${r.proposalsStaged}`
        : `${r.gateReason || ''} · recalled=${(r.recalledFactIds || []).length}`;

    row.append(top, detail);
    receiptsList.appendChild(row);
  }
}

function renderActivity(brain) {
  const activity = brain.conversationActivity || brain.activity;
  if (!activity) return;
  starterControls.render(brain);
  activityLabel.hidden = ['open_conversation', 'conversation_starters', 'premise_deck'].includes(activity.activity_id);
  activityLabel.textContent = activity.label;
  activityLabel.title = activity.label;
  syncChatAvailability();
}

async function changeActivity(...requests) {
  if (activityBusy || clearBusy || !currentBrain?.activity) return false;
  const notice = starterError;
  activityBusy = true;
  syncChatAvailability();
  notice.textContent = '';
  notice.hidden = true;
  renderActivity(currentBrain);
  try {
    let activity = currentBrain.activity;
    for (const request of requests) {
      const res = await fetch('/api/activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...request, expected_context_id: activity.activity_context_id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not change activity.');
      activity = data.activity || data.brain?.activity;
      if (!activity) throw new Error('The activity update is missing.');
      if (data.brain) renderBrain(data.brain);
    }
    return activity;
  } catch (err) {
    notice.textContent = err.message || String(err);
    notice.hidden = false;
    return false;
  } finally {
    activityBusy = false;
    syncChatAvailability();
    if (currentBrain) renderActivity(currentBrain);
  }
}

async function clearChat(disposition) {
  if (saveExchange.disabled || binExchange.disabled) return;
  const expectedTurnId = currentBrain.stmTurns.at(-1).id;
  clearBusy = true;
  syncChatAvailability();
  chatError.textContent = '';
  chatStatus.textContent = 'Clearing chat…';
  try {
    const res = await fetch('/api/chat/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ disposition, expected_turn_id: expectedTurnId }),
    });
    const result = await res.json();
    if (!res.ok || !result.ok) throw new Error(result.error || 'Could not clear the chat.');
    renderBrain(result.brain);
    chatStatus.textContent = result.archiveId ? 'Saved for training. Chat cleared.' : 'Exchange binned.';
  } catch (err) {
    chatStatus.textContent = '';
    chatError.textContent = err.message || String(err);
  } finally {
    clearBusy = false;
    syncChatAvailability();
    if (!conversation.hidden) chatInput.focus();
  }
}

async function setThinking() {
  const requested = thinkingToggle.checked;
  preferencesBusy = true;
  syncChatAvailability();
  chatError.textContent = '';
  try {
    const res = await fetch('/api/llm/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ thinkingEnabled: requested }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save thinking preference.');
    if (data.brain) renderBrain(data.brain);
  } catch (err) {
    thinkingToggle.checked = !requested;
    chatError.textContent = String(err);
  } finally {
    preferencesBusy = false;
    syncChatAvailability();
  }
}

function renderBrain(brain) {
  if (!brain) return;
  const latest = brain.stmTurns?.findLast(turn => turn.role === 'assistant' && turn.trace_id);
  if (latest) behavior.observeTurn({ id: latest.trace_id, number: latest.trace_number });
  recallPanel.observeLatest(latest ? { id: latest.trace_id, number: latest.trace_number } : null);
  if (latest) reactionsCard.observeLatest({ id: latest.trace_id, number: latest.trace_number });
  steveSidebar.setBrain(brain);
  currentBrain = brain;
  renderActivity(brain);

  if (brain.llm) {
    thinkingToggle.checked = brain.llm.thinkingEnabled === true;
    liveModelStatus.hidden = brain.llm.liveProvider !== 'openai';
    liveModelStatus.textContent = liveModelStatus.hidden ? '' : 'OpenAI handles live chat. Unsloth handles Sleep.';
  }

  if (brain.llm && !llmFormInitialized) {
    llmFormInitialized = true;
    llmBaseUrl.value = brain.llm.baseUrl || 'http://127.0.0.1:8888/v1';
    llmModel.value = brain.llm.model || '';
    llmThreshold.value = String(brain.llm.sleepThresholdTokens || llmThreshold.defaultValue);
    toggleAutoSleep.checked = Boolean(brain.llm.autoSleep);
    if (brain.llm.hasApiKey) {
      llmApiKey.placeholder = `Saved (${brain.llm.apiKeyMasked})`;
    }
  }

  if (brain.affect) {
    moodPill.textContent = brain.affect.mood || 'steady';
    affectMoodLabel.textContent = brain.affect.mood || 'steady';
    affValence.textContent = String(brain.affect.valence ?? 0);
    affArousal.textContent = String(brain.affect.arousal ?? 0);
    affIrritation.textContent = String(brain.affect.irritation ?? 0);
  }

  if (brain.pressure) {
    pressurePill.textContent = `${brain.pressure.percent}%`;
    pressureDetail.textContent = `${brain.pressure.totalTokens} / ${brain.pressure.thresholdTokens} tok (${brain.pressure.turnCount} turns)`;
    pressureFill.style.width = `${brain.pressure.percent}%`;
    pressureFill.classList.toggle('warn', Boolean(brain.pressure.sleepRecommended));
  }

  sleepBtn.disabled = chatInFlight || Boolean(brain.sleepRunning);
  sleepStatus.textContent = brain.sleepRunning
    ? 'Consolidating…'
    : brain.pressure?.sleepRecommended
      ? 'Consolidation recommended!'
      : 'Ready';

  if (!chatInFlight) {
    renderChat(brain.stmTurns || []);
    const lastReply = brain.stmTurns?.findLast(turn => turn.role === 'assistant');
    const lastChat = lastReply && brain.receipts?.find(r => r.kind === 'chat_turn' && r.turnIds?.[1] === lastReply.id);
    thinkingDraft = lastChat?.reasoningText || '';
    thinkingText.textContent = thinkingDraft;
    thinkingSummary.textContent = 'Steve’s thinking';
    thinkingPanel.hidden = !thinkingDraft;
  }
  renderProposals(brain.proposals || []);
  if (workspace.dataset.view === 'memory') reloadMemory();
  renderReceipts(brain.receipts || []);
  identityAnchors.innerHTML = '';
  const pinned = brain.identityAnchors || [];
  for (const line of pinned) {
    const item = document.createElement('li');
    item.textContent = line;
    identityAnchors.append(item);
  }
  const hasNotes = Boolean(brain.identityContext?.trim()) && !brain.identityContext.trim().endsWith('- No sleep-cycle notes yet.');
  identityEvidence.textContent = hasNotes && brain.identityRevision ? memoryLineage(brain.identityRevision) : '';
  renderIdentityDossier(brain.identityContext || '');
}

async function sendChat({ openingContextId } = {}) {
  if (chatInFlight || preferencesBusy || activityBusy || clearBusy) return;
  const isOpening = openingContextId !== undefined;
  const message = chatInput.value.trim();
  if (!isOpening && !message) return;
  const thinking = thinkingToggle.checked;

  chatError.textContent = '';
  chatStatus.textContent = thinking ? 'Thinking…' : 'Replying…';
  chatInFlight = true;
  syncChatAvailability();
  thinkingDraft = '';
  dialogueDraft = '';
  flushPreview();
  thinkingPanel.hidden = !thinking || currentBrain?.llm?.liveProvider === 'openai';
  thinkingPanel.open = false;
  thinkingSummary.textContent = 'Steve is thinking…';
  liveUserLabel.textContent = 'You';
  liveUserBubble.hidden = isOpening;
  liveUser.textContent = isOpening ? '' : message;
  liveLabel.textContent = thinking ? 'Steve · thinking…' : 'Steve · replying…';
  chatLive.hidden = false;
  chatLive.setAttribute('aria-busy', 'true');
  scrollToLatest();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(isOpening ? { opening_context_id: openingContextId } : {
          message,
          speaker: speakerInput.value.trim() || 'Brad',
        }),
        thinking,
        stream: true,
      }),
    });
    let data = null;
    if (res.ok && res.headers.get('content-type')?.includes('text/event-stream')) {
      for await (const event of readSseEvents(res.body)) {
        const update = JSON.parse(event.data);
        if (event.event === 'turn_started') {
          behavior.observeTurn(update);
        } else if (event.event === 'thinking') {
          thinkingDraft += update.delta || '';
          thinkingPanel.hidden = false;
          schedulePreview();
        } else if (event.event === 'dialogue') {
          dialogueDraft = update.text || '';
          liveLabel.textContent = 'Steve · replying…';
          chatStatus.textContent = 'Replying…';
          thinkingSummary.textContent = 'Steve’s thinking';
          schedulePreview();
        } else if (event.event === 'error') {
          throw new Error(update.error || 'Chat stream failed.');
        } else if (event.event === 'done') {
          data = update;
          break;
        }
      }
      if (!data) throw new Error('Reply interrupted before it finished. Please try again.');
    } else {
      data = await res.json();
    }
    chatInFlight = false;
    if (data.brain) renderBrain(data.brain);
    if (!res.ok || !data.ok) {
      chatError.textContent = data.error || 'Chat turn returned an error.';
      chatStatus.textContent = 'Error';
    } else {
      if (!isOpening) chatInput.value = '';
      chatStatus.textContent = data.receipt?.finishReason === 'length'
        ? 'Reply reached its length limit'
        : '';
    }
  } catch (err) {
    chatError.textContent = String(err);
    chatStatus.textContent = 'Error';
  } finally {
    chatInFlight = false;
    flushPreview();
    chatLive.hidden = true;
    chatLive.setAttribute('aria-busy', 'false');
    thinkingSummary.textContent = chatStatus.textContent === 'Error' ? 'Steve’s thinking · interrupted' : 'Steve’s thinking';
    thinkingPanel.hidden = !thinkingDraft;
    if (currentBrain) renderChat(currentBrain.stmTurns || []);
    if (chatStatus.textContent !== 'Error') celebrateReply();
    syncChatAvailability();
    if (!conversation.hidden) chatInput.focus();
  }
}

/** Steve's newest reply lands with a glow and a burst of stars from his name. */
function celebrateReply() {
  const bubble = [...chatLog.querySelectorAll('.chat-bubble.assistant')].at(-1);
  if (!bubble) return;
  bubble.classList.add('just-arrived');
  bubble.addEventListener('animationend', () => bubble.classList.remove('just-arrived'), { once: true });
  burstFrom(bubble.querySelector('.chat-head strong'), { count: 16, speed: 160 });
}

async function reviewProposal(id, decision) {
  const res = await fetch('/api/proposals/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, decision }),
  });
  const data = await res.json();
  if (data.brain) renderBrain(data.brain);
}

async function supersedeFact(id) {
  const res = await fetch('/api/facts/supersede', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  const data = await res.json();
  if (data.brain) renderBrain(data.brain);
}

async function runSleepNow() {
  sleepBtn.disabled = true;
  sleepStatus.textContent = 'Running Sleep / Dream Cycle…';
  try {
    const res = await fetch('/api/sleep', { method: 'POST' });
    const data = await res.json();
    if (data.brain) renderBrain(data.brain);
    sleepStatus.textContent = data.ok
      ? `Consolidated ${data.consolidatedTurns} turns (${data.mode})`
      : data.error || 'Nothing to consolidate';
  } catch (err) {
    sleepStatus.textContent = String(err);
  } finally {
    syncChatAvailability();
  }
}

async function saveLlmSettings(statusText = 'Saved') {
  const patch = {
    baseUrl: llmBaseUrl.value.trim(),
    model: llmModel.value.trim(),
    sleepThresholdTokens: Number(llmThreshold.value) || Number(llmThreshold.defaultValue),
    autoSleep: toggleAutoSleep.checked,
  };
  if (llmApiKey.value.trim()) {
    patch.apiKey = llmApiKey.value.trim();
  }
  const res = await fetch('/api/llm/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (data.ok) {
    llmApiKey.value = '';
    llmFormInitialized = false;
    renderBrain(data.brain);
    llmStatus.textContent = typeof statusText === 'string' ? statusText : 'Saved';
  }
}

async function testLlmConnection() {
  llmStatus.textContent = 'Testing…';
  detectedModelsRow.style.display = 'none';
  detectedModelsRow.innerHTML = '';

  const payload = {
    baseUrl: llmBaseUrl.value.trim(),
  };
  if (llmApiKey.value.trim()) {
    payload.apiKey = llmApiKey.value.trim();
  }

  try {
    const res = await fetch('/api/llm/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!data.ok) {
      llmStatus.textContent = `Auth/Conn error: ${data.error}`;
      return;
    }

    if (data.models.length > 0) {
      if (!llmModel.value.trim()) {
        llmModel.value = data.models[0];
      }
      detectedModelsRow.style.display = 'flex';
      for (const m of data.models) {
        const chip = document.createElement('button');
        chip.className = 'btn sm';
        chip.textContent = m;
        chip.addEventListener('click', () => {
          llmModel.value = m;
          saveLlmSettings('Saved model');
        });
        detectedModelsRow.appendChild(chip);
      }
    }

    await saveLlmSettings(
      `Connected & saved (${data.models.length} model${data.models.length === 1 ? '' : 's'})`
    );
  } catch (err) {
    llmStatus.textContent = String(err);
  }
}

const cockpitVoiceBtn = document.getElementById('cockpit-voice-button');
let stageVoiceAvailable = false;
let stageVoiceEnabled = false;
let stageVoiceReady = false;

function renderStageVoiceButton() {
  cockpitVoiceBtn.disabled = !stageVoiceAvailable || !stageVoiceReady;
  cockpitVoiceBtn.textContent = stageVoiceAvailable ? `Stage Voice: ${stageVoiceEnabled ? 'On' : 'Off'}` : 'Stage voice paused';
  cockpitVoiceBtn.classList.toggle('voice-enabled', stageVoiceEnabled);
  cockpitVoiceBtn.setAttribute('aria-pressed', String(stageVoiceEnabled));
  if (!stageVoiceAvailable) cockpitVoiceBtn.title = 'Stage voice is deferred';
  else cockpitVoiceBtn.title = stageVoiceReady ? 'Mute or unmute Steve’s voice on /stage' : 'Enable Steve audio on /stage first';
}

cockpitVoiceBtn.addEventListener('click', () => {
  if (!stageVoiceAvailable || !stageVoiceReady) return;
  sendWs({ type: 'stage_voice', enabled: !stageVoiceEnabled });
});

const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition;
let pttRecognition = null;
let pttListening = false;
let pttFinalText = '';
let pttSubmitOnEnd = false;

function setPttUi(listening) {
  pttListening = listening;
  pttBtn.textContent = listening ? 'Listening…' : 'Mic';
  pttBtn.classList.toggle('ptt-listening', listening);
  pttBtn.setAttribute('aria-pressed', String(listening));
}

function togglePtt() {
  if (pttListening && pttRecognition) {
    pttSubmitOnEnd = true;
    pttRecognition.stop();
    return;
  }
  if (!SpeechRecognitionApi) {
    chatError.textContent = 'Speech recognition is not supported in this browser.';
    return;
  }
  if (sendChatBtn.disabled) return;
  chatError.textContent = '';
  pttFinalText = '';
  pttSubmitOnEnd = false;
  const recognition = new SpeechRecognitionApi();
  recognition.lang = 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    let interim = '';
    let finals = '';
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) finals += result[0].transcript;
      else interim += result[0].transcript;
    }
    pttFinalText = finals;
    chatInput.value = `${finals}${interim}`.trim();
  };
  recognition.onerror = (event) => {
    pttSubmitOnEnd = false;
    setPttUi(false);
    pttRecognition = null;
    if (event.error && event.error !== 'aborted' && event.error !== 'no-speech') {
      chatError.textContent = `Mic error: ${event.error}`;
    }
  };
  recognition.onend = () => {
    const shouldSend = pttSubmitOnEnd;
    pttSubmitOnEnd = false;
    setPttUi(false);
    pttRecognition = null;
    const text = (chatInput.value || pttFinalText).trim();
    if (shouldSend && text && !sendChatBtn.disabled) {
      chatInput.value = text;
      void sendChat();
    }
  };
  pttRecognition = recognition;
  setPttUi(true);
  chatStatus.textContent = 'Listening… press again to send.';
  recognition.start();
}

function connectWebSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.addEventListener('open', () => {
    connDot.className = 'dot ok';
    connText.textContent = 'Connected';
    sendWs({ type: 'hello', role: 'controls' });
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'init') {
      poses = msg.poses || {};
      performanceControls.setCatalog(msg.reactions);
      behavior.setCatalog(msg.reactions);

      renderPoses();
      renderState(msg.state, msg.clients);
      renderBrain(msg.brain);
      return;
    }

    if (msg.type === 'state_update' || msg.type === 'presence') {
      renderState(msg.state, msg.clients);
      return;
    }

    if (msg.type === 'brain_update') {
      renderBrain(msg.brain);
      return;
    }

    if (msg.type === 'behavior_update') {
      behavior.updated(msg);
      steveSidebar.setPlayback(msg.id, msg.playback);
      return;
    }

    if (msg.type === 'stage_voice_state') {
      stageVoiceAvailable = msg.available === true;
      stageVoiceEnabled = msg.enabled === true;
      stageVoiceReady = msg.stageReady === true;
      renderStageVoiceButton();
      return;
    }

    if (msg.type === 'performance_state') {
      performanceControls.setState(msg);
      behavior.setPerformanceState(msg);

      return;
    }

    if (msg.type === 'performance_error') {
      performanceControls.showError(msg.error || 'Could not play cues.');
      return;
    }

    if (msg.type === 'ptt_toggle') {
      togglePtt();
      return;
    }

    if (msg.type === 'error') {
      aiError.textContent = msg.error || 'Command rejected.';
    }
  });

  ws.addEventListener('close', () => {
    performanceControls.setState({ stageReady: false, activeId: null, receipts: [] });
    behavior.setPerformanceState({ stageReady: false, activeId: null, receipts: [] });


    connDot.className = 'dot err';
    connText.textContent = 'Reconnecting…';
    stageVoiceEnabled = false;
    stageVoiceReady = false;
    renderStageVoiceButton();
    setTimeout(connectWebSocket, 1500);
  });
}

pttBtn.addEventListener('click', () => togglePtt());
sendChatBtn.addEventListener('click', () => sendChat());
saveExchange.addEventListener('click', () => clearChat('saved_for_training'));
binExchange.addEventListener('click', () => clearChat('binned'));
thinkingToggle.addEventListener('change', setThinking);
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChat();
  }
});

sleepBtn.addEventListener('click', runSleepNow);
saveLlmBtn.addEventListener('click', saveLlmSettings);
testLlmBtn.addEventListener('click', testLlmConnection);

burstBtn.addEventListener('click', () => {
  sendWs({ type: 'trigger_burst', kind: 'fireworks_joy' });
});

resetBtn.addEventListener('click', () => {
  sendWs({ type: 'reset_neutral', source: 'human-reset' });
});

for (const btn of document.querySelectorAll('[data-bg]')) {
  btn.addEventListener('click', () => {
    sendWs({ type: 'set_stage', patch: { background: btn.dataset.bg } });
  });
}

for (const btn of document.querySelectorAll('[data-cam]')) {
  btn.addEventListener('click', () => {
    sendWs({ type: 'set_stage', patch: { cameraPreset: btn.dataset.cam } });
  });
}

toggleBlink.addEventListener('change', () => {
  sendWs({ type: 'set_stage', patch: { autoBlink: toggleBlink.checked } });
});

toggleIdle.addEventListener('change', () => {
  sendWs({ type: 'set_stage', patch: { idleMotion: toggleIdle.checked } });
});

toggleVfx.addEventListener('change', () => {
  sendWs({ type: 'set_stage', patch: { effectsEnabled: toggleVfx.checked } });
});

toggleCaption.addEventListener('change', () => {
  sendWs({ type: 'set_stage', patch: { showCaption: toggleCaption.checked } });
});

toggleChatOverlay.addEventListener('change', () => {
  sendWs({ type: 'set_stage', patch: { showChatOverlay: toggleChatOverlay.checked } });
});

sendAiBtn.addEventListener('click', async () => {
  aiError.textContent = '';
  let parsed;
  try {
    parsed = JSON.parse(aiJsonInput.value);
  } catch {
    aiError.textContent = 'Invalid JSON syntax.';
    return;
  }

  try {
    const res = await fetch('/api/pose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pose: parsed.pose,
        response: parsed.response ?? '',
        source: 'ai-sim',
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      aiError.textContent = data.error || 'Server rejected pose.';
    }
  } catch (err) {
    aiError.textContent = String(err);
  }
});

window.addEventListener('keydown', (event) => {
  if (workspace.dataset.view !== 'settings' || !stageSettings.open || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      (event.target && ['TEXTAREA', 'INPUT', 'SELECT'].includes(event.target.tagName))) {
    return;
  }
  if (event.key === 'Escape' || event.key === '0') {
    sendWs({ type: 'reset_neutral', source: 'human-hotkey' });
    return;
  }
  const num = Number(event.key);
  if (num >= 1 && num <= 9 && poseOrder[num - 1]) {
    triggerPose(poseOrder[num - 1]);
  }
});

connectWebSocket();
