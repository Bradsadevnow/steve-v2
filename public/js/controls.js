import { readSseEvents } from './sse.js';
import { PerformanceControls } from './performance-controls.js';
import { SteveSidebar } from './steve-sidebar.js';
import { StarterControls } from './starter-controls.js';
import { BehaviorControls } from './behavior-controls.js';
import { DreamControls } from './dream-controls.js';
import { TurnDrawer } from './turn-drawer.js';
import { Bedtime } from './bedtime.js';
import { MemoryGraph, memoryFeelings, memoryLabel } from './memory-graph.js';
import { appendMemoryEvidence, MemoryConversations } from './memory-conversations.js';
import { ConsolidationPanel } from './consolidation-panel.js';
import { SnapshotsPanel } from './memory-snapshots.js';
import { IdentityPanel } from './identity-panel.js';
import { ToolsPanel } from './tools-panel.js';
import { RickrollPlayer, toolCard } from './tool-cards.js';
import { ImaginationPanel } from './imagination-panel.js';
import { DaydreamDeck } from './daydream-deck.js';
import { feelingLabel } from './feelings.js';
import { ChatShots, SHOT_MARKER } from './chat-shots.js';
import { applyMoodTint, chatMascot, ChatStage, newIds, PRESSURE_CAT_TITLES, pressureCatState } from './cockpit-charm.js';
import { burstFrom, feelingOf, fireworks, initSparkle, sendToSky, setSparkleLevel, sparkleLevel, sparkleMotion, sparkleOrigin, sparklePage } from './sparkle.js';

initSparkle();
const SPARKLE_HELP = {
  off: 'Decorative sparkle is off.',
  cozy: 'Soft stars, a cursor trail, and small bursts.',
  max: 'Brighter bursts and a thicker glitter trail.',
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
    if (sparkleOrigin(button)) burstFrom(button, { count: 16 });
  });
}
renderSparkleLevel();

const connDot = document.getElementById('conn-dot');
const connText = document.getElementById('conn-text');

const poseGrid = document.getElementById('pose-grid');
const burstBtn = document.getElementById('burst-btn');
const resetBtn = document.getElementById('reset-btn');
const manualPoseStatus = document.getElementById('manual-pose-status');

// Chat
const chatLog = document.getElementById('chat-log');
const chatScroll = document.getElementById('chat-scroll');
const chatStatus = document.getElementById('chat-status');
const chatError = document.getElementById('chat-error');
const speakerInput = document.getElementById('speaker-input');
const chatInput = document.getElementById('chat-input');
const pttBtn = document.getElementById('ptt-btn');
const sendChatBtn = document.getElementById('send-chat-btn');
const retryChatBtn = document.getElementById('retry-chat-btn');
const saveExchange = document.getElementById('save-exchange');
const binExchange = document.getElementById('bin-exchange');
const activityLabel = document.getElementById('activity-label');
const starterError = document.getElementById('starter-error');
let activityBusy = false;
let clearBusy = false;
const thinkingEffort = document.getElementById('thinking-effort');
const thinkingLevelNote = document.getElementById('thinking-level-note');
const thinkingPanel = document.getElementById('thinking-panel');
const thinkingSummary = document.getElementById('thinking-summary');
const thinkingText = document.getElementById('thinking-text');
const chatLive = document.getElementById('chat-live');
const liveUserBubble = document.getElementById('live-user-bubble');
const liveUser = document.getElementById('live-user');
const liveUserLabel = document.getElementById('live-user-label');
const liveLabel = document.getElementById('live-label');
const liveDialogue = document.getElementById('live-dialogue');

// Settings
const liveModelStatus = document.getElementById('live-model-status');
const lastReplyModel = document.getElementById('last-reply-model');
const memoryPreferences = document.getElementById('memory-preferences');
const memorySettingsStatus = document.getElementById('memory-settings-status');
const llmThreshold = document.getElementById('llm-threshold');
const toggleAutoSleep = document.getElementById('toggle-autosleep');
const saveMemoryBtn = document.getElementById('save-memory-settings');
const memorySettingsDraft = new Map();
let memorySettingsSaving = false;

const toggleBlink = document.getElementById('toggle-blink');
const toggleIdle = document.getElementById('toggle-idle');
const toggleVfx = document.getElementById('toggle-vfx');
const toggleCaption = document.getElementById('toggle-caption');
const toggleChatOverlay = document.getElementById('toggle-chat-overlay');
const toggleChatBox = document.getElementById('toggle-chat-box');
const toggleMusicTitle = document.getElementById('toggle-music-title');

// Memory and identity
const tokenPressure = document.getElementById('token-pressure');
const pressureMeter = document.getElementById('pressure-meter');
const pressureDetail = document.getElementById('pressure-detail');
const pressureFill = document.getElementById('pressure-fill');
const pressureCat = document.getElementById('pressure-cat');
// Screenshots for Steve: paste or drop one into Chat, or 📸 to grab a frame from a shared window.
const shots = new ChatShots(document, {
  input: chatInput, dropZone: chatInput.closest?.('.chat-panel'), tray: document.getElementById('shot-tray'),
  captureButton: document.getElementById('shot-btn'), onChange: () => syncChatAvailability?.(),
});
// The stage can sit above the chat for one-screen demos, with the chat tucked into the lower third.
const chatStageHolder = document.getElementById('chat-stage');
let chatStage = null;
if (chatStageHolder) {
  chatStage = new ChatStage(document, { panel: chatStageHolder.closest?.('.chat-panel'), holder: chatStageHolder,
    buttons: [...document.querySelectorAll('[data-stage-mode]')], history: document.getElementById('chat-stage-history') });
}
// The sleepy cat points you to "Tuck him in" instead of pressing it, so bedtime only ever starts from its own button.
pressureCat?.addEventListener('click', () => {
  const tuck = document.getElementById('bedtime-tuck');
  const lock = document.getElementById('bedtime-lock');
  if (pressureCat.dataset.state === 'asleep' && tuck && lock && !lock.hidden) {
    tuck.focus();
    sparkleMotion(tuck, 'sparkle-catch');
    burstFrom(tuck, { count: 10, speed: 70, size: 3, colors: ['#cbb8ff', '#ffe9a8', '#fff3ff'] });
  } else {
    sparkleMotion(pressureCat, 'is-purring');
  }
});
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
let memoryLinks = { links: [], merges: [], replaced: [], dreams: [], retired: [], findingLinks: false, linkPass: null };

document.getElementById('stage-mood-demo-open')?.addEventListener('click', () => {
  sendWs({ type: 'stage_mood_demo_toggle' });
});

let ws = null;
let poses = {};
let poseOrder = [];
let currentState = null;
let currentBrain = null;
let chatInFlight = false;
let failedChat = null;
let preferencesBusy = false;
let thinkingDraft = '';
let thinkingIsSummary = false;
let recentReasoning = null;
let dialogueDraft = '';
let previewFrame = null;

function syncChatAvailability() {
  // Bedtime: chat waits while Steve is due for bed or asleep.
  sendChatBtn.disabled = chatInFlight || preferencesBusy || activityBusy || clearBusy || bedtime.locked;
  retryChatBtn.disabled = sendChatBtn.disabled;
  retryChatBtn.hidden = failedChat === null;
  saveExchange.disabled = binExchange.disabled = sendChatBtn.disabled || !currentBrain?.stmTurns?.length || Boolean(currentBrain.sleepRunning);
  chatInput.disabled = chatInFlight || bedtime.locked;
  thinkingEffort.disabled = chatInFlight || preferencesBusy || !currentBrain?.llm;
  starterControls.setBusy(chatInFlight || preferencesBusy || activityBusy || clearBusy || bedtime.locked);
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
  manualPoseStatus.textContent = '';
  sendWs({ type: 'set_pose', pose: poseId, source: 'human' });
}

const workspace = document.getElementById('workspace');
const conversation = document.getElementById('conversation');
const startersPanel = document.getElementById('starters-panel');
const memoryPanel = document.getElementById('memory-panel');
const reactionsPanel = document.getElementById('reactions-panel');
const nerdstatsPanel = document.getElementById('nerdstats-panel');
const imaginationPanel = document.getElementById('imagination-panel');
const memoryDreamsPanel = document.getElementById('memory-dreams-panel');
const dreamsImaginationPanel = document.getElementById('dreams-imagination-panel');
const dreamsPanel = document.getElementById('dreams-panel');
const behavior = new BehaviorControls(document);
// Every five reviewed conversations Steve gets sleepy; chat locks until he's tucked in and wakes up.
const bedtime = new Bedtime(document, { onLockChange: () => syncChatAvailability() });
const dreams = new DreamControls(document, {
  onSelectDream: dream => {
    imagination.setDreamFilter(dream?.id ?? null, dream?.title ?? '');
    if (imaginationDreamClearBtn) imaginationDreamClearBtn.hidden = !dream;
    renderImaginationDreamList();
    renderImaginationDreamAssets();
  },
});
const imaginationSideDreamsBtn = document.getElementById('imagination-side-dreams');
const imaginationSideInspectorBtn = document.getElementById('imagination-side-inspector');
const imaginationSideDaydreamsBtn = document.getElementById('imagination-side-daydreams');
const imaginationDrawerLabel = document.getElementById('imagination-drawer-label');
const imaginationAssetsLabel = document.getElementById('imagination-assets-label');
const imaginationDreamDrawer = document.getElementById('imagination-dream-drawer');
const imaginationInspector = document.getElementById('imagination-inspector');
const imaginationDreamList = document.getElementById('imagination-dream-list');
const imaginationDreamClearBtn = document.getElementById('imagination-dream-clear');
const imaginationDreamAssetsWrap = document.getElementById('imagination-dream-assets-wrap');
const imaginationDreamAssetsCount = document.getElementById('imagination-dream-assets-count');
const imaginationDreamAssets = document.getElementById('imagination-dream-assets');
let imaginationSidebarMode = 'dreams';

// The sidebar beside the constellation: the Dream library, the Daydreams (played cards), or the Inspector.
// Dreams and daydreams share one drawer, each listing only its own kind.
function setImaginationSidebar(mode) {
  const previous = imaginationSidebarMode;
  imaginationSidebarMode = ['inspector', 'daydreams'].includes(mode) ? mode : 'dreams';
  const drawer = imaginationSidebarMode !== 'inspector';
  if (imaginationDreamDrawer) imaginationDreamDrawer.hidden = !drawer;
  if (imaginationInspector) imaginationInspector.hidden = drawer;
  for (const [btn, name] of [[imaginationSideDreamsBtn, 'dreams'], [imaginationSideDaydreamsBtn, 'daydreams'], [imaginationSideInspectorBtn, 'inspector']]) {
    btn?.classList.toggle('active', imaginationSidebarMode === name);
    btn?.setAttribute('aria-pressed', String(imaginationSidebarMode === name));
  }
  const daydreams = imaginationSidebarMode === 'daydreams';
  if (imaginationDrawerLabel) imaginationDrawerLabel.textContent = daydreams ? 'Select a daydream' : 'Select a dream';
  if (imaginationAssetsLabel) imaginationAssetsLabel.textContent = daydreams ? 'Cast of this daydream' : 'Assets in this dream';
  if (drawer && previous !== imaginationSidebarMode) renderImaginationDreamList();
}

imaginationSideDreamsBtn?.addEventListener('click', () => setImaginationSidebar('dreams'));
imaginationSideDaydreamsBtn?.addEventListener('click', () => setImaginationSidebar('daydreams'));
imaginationSideInspectorBtn?.addEventListener('click', () => setImaginationSidebar('inspector'));

const imagination = new ImaginationPanel(document, {
  onSelectNode: () => setImaginationSidebar('inspector'),
});
// The card game lives under the constellation now, as the Daydream deck (2026-12-09).
new DaydreamDeck(document, { onChanged: () => void dreams.load().then(() => renderImaginationDreamList()) });

function renderImaginationDreamList() {
  if (!imaginationDreamList) return;
  const daydreams = imaginationSidebarMode === 'daydreams';
  const list = (dreams.state?.dreams || []).filter(dream => Boolean(dream.daydream) === daydreams);
  const shows = dreams.state?.shows || [];
  imaginationDreamList.innerHTML = '';
  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'subtext cute-empty';
    empty.textContent = daydreams ? 'No daydreams yet. Play a card in the Daydream deck below ✨' : 'No dreams yet. Sweet ones are coming.';
    imaginationDreamList.append(empty);
  }
  for (const dream of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = daydreams ? 'dream-choice daydream-choice' : 'dream-choice';
    const active = imagination.activeDreamId === dream.id;
    btn.setAttribute('aria-pressed', String(active));
    const title = document.createElement('strong');
    title.textContent = dream.title || `Dream #${dream.id}`;
    const meta = document.createElement('span');
    meta.className = 'subtext';
    meta.textContent = new Date(dream.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' });
    btn.append(title, meta);
    if (daydreams) {
      if (dream.card) {
        const card = document.createElement('span');
        card.className = 'daydream-choice-card';
        card.textContent = dream.card;
        btn.append(card);
      }
      const show = shows.find(item => item.dreamId === dream.id);
      if (show) {
        const badge = document.createElement('span');
        badge.className = 'dream-choice-badge';
        badge.dataset.status = show.status === 'ready' ? 'ready' : '';
        badge.textContent = show.status === 'ready' ? 'Show ready' : show.status === 'failed' ? 'Show failed' : 'Show in progress';
        meta.append(' · ', badge);
      }
      if (show?.status === 'ready') {
        const play = document.createElement('span');
        play.className = 'btn sm sticker-action daydream-choice-play';
        play.setAttribute('role', 'button');
        play.tabIndex = 0;
        play.textContent = '▶ Play on stage';
        const start = async event => {
          event.stopPropagation();
          const response = await fetch(`/api/dreams/shows/${show.id}/play`, { method: 'POST' });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) play.textContent = data.error || 'Couldn’t start it';
        };
        play.addEventListener('click', start);
        play.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') void start(event); });
        btn.append(play);
      }
    }
    btn.addEventListener('click', () => {
      imagination.setDreamFilter(dream.id, dream.title || '');
      dreams.dreamId = dream.id;
      if (dreams.state) dreams.render();
      if (imaginationDreamClearBtn) imaginationDreamClearBtn.hidden = false;
      renderImaginationDreamList();
      renderImaginationDreamAssets();
    });
    imaginationDreamList.append(btn);
  }
  renderImaginationDreamAssets();
}

function renderImaginationDreamAssets() {
  if (!imaginationDreamAssetsWrap || !imaginationDreamAssets) return;
  const dreamId = imagination.activeDreamId;
  if (dreamId == null) {
    imaginationDreamAssetsWrap.hidden = true;
    imaginationDreamAssets.innerHTML = '';
    return;
  }
  const nodes = (imagination.data?.nodes || []).filter(
    n => (n.dreamIds || []).includes(dreamId) || n.sourceDreamId === dreamId,
  );
  imaginationDreamAssetsWrap.hidden = false;
  if (imaginationDreamAssetsCount) {
    imaginationDreamAssetsCount.textContent = `(${nodes.length})`;
  }
  imaginationDreamAssets.innerHTML = '';
  if (!nodes.length) {
    const empty = document.createElement('p');
    empty.className = 'subtext';
    empty.textContent = 'No imagination nodes linked to this dream yet.';
    imaginationDreamAssets.append(empty);
    return;
  }
  const groups = [
    { type: 'place', label: 'Places' },
    { type: 'character', label: 'Characters' },
    { type: 'artifact', label: 'Artifacts' },
  ];
  const knownTypes = new Set(groups.map(g => g.type));
  const extraTypes = [...new Set(nodes.map(n => n.type).filter(t => t && !knownTypes.has(t)))];
  for (const t of extraTypes) groups.push({ type: t, label: t });

  for (const group of groups) {
    const groupNodes = nodes.filter(n => n.type === group.type);
    if (!groupNodes.length) continue;
    const heading = document.createElement('div');
    heading.className = 'imagination-asset-group-title';
    heading.textContent = `${group.label} (${groupNodes.length})`;
    imaginationDreamAssets.append(heading);
    for (const node of groupNodes) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'imagination-asset-row';
      item.dataset.type = node.type;
      if (node.anchorUrl) {
        const thumb = document.createElement('img');
        thumb.src = node.anchorUrl;
        thumb.alt = '';
        thumb.className = 'imagination-asset-thumb';
        item.append(thumb);
      } else {
        const dot = document.createElement('span');
        dot.className = 'imagination-asset-dot';
        dot.dataset.type = node.type;
        item.append(dot);
      }
      const text = document.createElement('div');
      text.className = 'imagination-asset-text';
      const name = document.createElement('strong');
      name.textContent = node.name;
      const roleInfo = (node.dreamRoles || []).find(r => r.dreamId === dreamId)?.role;
      if (roleInfo) {
        const meta = document.createElement('span');
        meta.className = 'subtext';
        meta.textContent = roleInfo;
        text.append(name, meta);
      } else {
        text.append(name);
      }
      item.append(text);
      item.addEventListener('click', () => imagination.selectNode(node.id));
      imaginationDreamAssets.append(item);
    }
  }
}

imaginationDreamClearBtn?.addEventListener('click', () => {
  imagination.setDreamFilter(null);
  if (imaginationDreamClearBtn) imaginationDreamClearBtn.hidden = true;
  renderImaginationDreamList();
  renderImaginationDreamAssets();
});
const rickroll = new RickrollPlayer(document);
const tools = new ToolsPanel(document, {
  onUpdate: state => {
    if (currentBrain) renderChat(currentBrain.stmTurns || []);
    rickroll.check(state?.receipts);
  },
});
tools.setVisible(true);
const turnCueCounts = new Map();
const turnDrawer = new TurnDrawer(document, {
  // The Chat sidebar draws each turn with NerdStats' own renderer, so you never have to leave Chat to see it.
  renderStory: (container, data, options) => behavior.renderStory(container, data, options),
  onChange: () => {
    for (const button of chatLog.querySelectorAll('[data-turn-id]')) {
      button.setAttribute('aria-expanded', String(button.dataset.turnId === turnDrawer.shown?.id));
    }
  },
  onCount: updateChatCueCount,
  restoreFocus: opener => {
    const button = [...chatLog.querySelectorAll('[data-turn-id]')].find(button => button.dataset.turnId === opener?.dataset.turnId);
    (button || chatInput).focus({ preventScroll: true });
  },
});
const memoryGraph = new MemoryGraph(document, {
  renderDetails: renderMemoryDetails,
  reload: () => reloadMemory(),
  // A moon's card can jump to the same dream in Dreams & Imagination.
  openDream: id => {
    document.querySelector('[data-view="imagination"]')?.click();
    dreams.showDream(id);
  },
});
// A review can start a consolidation run on its own, so the Consolidation card checks in after each one.
const memoryConversations = new MemoryConversations(document, {
  activityLabel: memoryActivityLabel,
  onDecision: (brain, { admittedFact, replayed } = {}, origin) => {
    renderBrain(brain);
    consolidation.load();
    if (!replayed) void celebrateMemoryApproval(admittedFact?.id, origin);
  },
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

const steveSidebar = new SteveSidebar(document, (id, number, opener) => turnDrawer.show({ id, number }, opener));
const settingsPanel = document.getElementById('settings-panel');
const poseSettings = document.getElementById('pose-settings');
const viewButtons = document.querySelectorAll('.view-btn');
const memorySubviewButtons = document.querySelectorAll('[data-memory-subview]');
const dreamsSubviewButtons = document.querySelectorAll('[data-dreams-subview]');
let memorySubview = 'memory';
let dreamsSubview = 'dreams';

function applyMemorySubview() {
  const inMemory = workspace.dataset.view === 'memory-dreams';
  memoryPanel.hidden = !inMemory || memorySubview !== 'memory';
  identityPanel.hidden = !inMemory || memorySubview !== 'identity';
  for (const btn of memorySubviewButtons) {
    const active = btn.dataset.memorySubview === memorySubview;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  identity.setVisible(inMemory && memorySubview === 'identity');
  memoryConversations.setVisible(inMemory && memorySubview === 'memory');
  consolidation.setVisible(inMemory && (memorySubview === 'memory' || memorySubview === 'identity'));
  snapshots.setVisible(inMemory && memorySubview === 'memory');
  memoryGraph.setVisible(inMemory && memorySubview === 'memory');
  if (inMemory && memorySubview === 'memory') reloadMemory();
}

function applyDreamsSubview() {
  const inDreams = workspace.dataset.view === 'imagination';
  dreamsPanel.hidden = !inDreams;
  imaginationPanel.hidden = !inDreams;
  imagination.setVisible(inDreams);
  if (inDreams) {
    void dreams.load().then(() => renderImaginationDreamList());
  }
}

for (const btn of memorySubviewButtons) {
  btn.addEventListener('click', () => {
    const changed = memorySubview !== btn.dataset.memorySubview;
    memorySubview = btn.dataset.memorySubview;
    applyMemorySubview();
    if (changed) sparklePage(workspace);
  });
}

for (const btn of dreamsSubviewButtons) {
  btn.addEventListener('click', () => {
    dreamsSubview = btn.dataset.dreamsSubview;
    applyDreamsSubview();
  });
}

function showView(requestedView) {
  const previousView = workspace.dataset.view;
  const previousMemorySubview = memorySubview;
  let view = requestedView;
  if (view === 'memory' || view === 'identity') {
    memorySubview = view;
    view = 'memory-dreams';
  } else if (view === 'dreams' || view === 'imagination') {
    dreamsSubview = view;
    view = 'imagination';
  } else if (view === 'behavior') {
    view = 'nerdstats';
  } else if (view === 'stage') {
    view = 'reactions';
  } else if (view === 'tools') {
    view = 'chat';
  }
  const atBottom = conversation.hidden || isChatAtBottom();
  if (view !== 'chat') turnDrawer.close({ focus: false });
  workspace.dataset.view = view;
  conversation.hidden = view !== 'chat';
  memoryDreamsPanel.hidden = view !== 'memory-dreams';
  if (dreamsImaginationPanel) dreamsImaginationPanel.hidden = view !== 'imagination';
  reactionsPanel.hidden = view !== 'reactions';
  nerdstatsPanel.hidden = view !== 'nerdstats';
  behavior.setVisible(view === 'nerdstats');
  tools.setVisible(view === 'chat' || view === 'nerdstats' || view === 'reactions');
  settingsPanel.hidden = view !== 'settings';
  startersPanel.hidden = view !== 'starters';
  applyMemorySubview();
  applyDreamsSubview();
  for (const button of viewButtons) {
    const active = button.dataset.view === view;
    // The page sweep and button click already supply the stars.
    if (active && !button.classList.contains('active') && sparkleOrigin(button)) {
      button.classList.add('just-picked');
      button.addEventListener('animationend', () => button.classList.remove('just-picked'), { once: true });
    }
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (atBottom && !conversation.hidden) scrollToLatest();
  if (previousView !== view || (view === 'memory-dreams' && previousMemorySubview !== memorySubview)) sparklePage(workspace);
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

function renderState(state) {
  currentState = state;

  if (!state) return;

  syncActivePoseHighlight();

  if (state.stage) {
    for (const btn of document.querySelectorAll('[data-bg]')) {
      const active = btn.dataset.bg === state.stage.background;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of document.querySelectorAll('[data-cam]')) {
      const active = btn.dataset.cam === state.stage.cameraPreset;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    toggleBlink.checked = Boolean(state.stage.autoBlink);
    toggleIdle.checked = Boolean(state.stage.idleMotion);
    toggleVfx.checked = state.stage.effectsEnabled !== false;
    toggleCaption.checked = Boolean(state.stage.showCaption);
    toggleChatOverlay.checked = Boolean(state.stage.showChatOverlay);
    toggleChatBox.checked = Boolean(state.stage.showChatBox);
    toggleMusicTitle.checked = state.stage.showMusicTitle !== false;
  }
}

function replyDetailsLabel(reaction, count, effort) {
  const label = reaction ? feelingLabel(reaction) : 'Turn details';
  return [label, count ? `${count} ${count === 1 ? 'gesture' : 'gestures'}` : null,
    effort && effort !== 'none' ? 'Thinking' : null].filter(Boolean).join(' · ');
}

function updateChatCueCount(id, count) {
  if (!id || !Number.isInteger(count) || !currentBrain?.stmTurns?.some(turn => turn.trace_id === id)) return;
  turnCueCounts.set(id, count);
  const button = [...chatLog.querySelectorAll('[data-turn-id]')].find(button => button.dataset.turnId === id);
  if (button) button.firstChild.textContent = replyDetailsLabel(button.dataset.reaction, count, button.dataset.effort);
}

/** The Chat heading carries the name Steve gave this conversation. */
function renderChatTitle(name) {
  const heading = document.getElementById('chat-title');
  if (!heading) return;
  heading.textContent = 'Chat';
  if (!name) return;
  const chip = document.createElement('span');
  chip.className = 'chat-name';
  chip.textContent = name;
  chip.title = 'Steve named this conversation. The name and his feeling pick his stage music.';
  heading.append(chip);
}

// On the chat's stage his newest reply is spoken in the stage's speech bubble; the chat holds it back until the
// stage says the bubble is done, then files it into the history. A stage that never answers doesn't hide it for long.
const STAGE_SPEECH_WAIT_MS = 90_000;
const doneOnStage = new Set();
const releaseStageReply = id => {
  doneOnStage.add(String(id));
  for (const bubble of chatLog.querySelectorAll('.chat-bubble.is-on-stage')) {
    if (bubble.dataset.stageTurn === String(id)) bubble.classList.remove('is-on-stage');
  }
};
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.data?.type !== 'steve-speech-done') return;
  releaseStageReply(String(event.data.key || '').split(':')[0]);
});

function renderChat(turns = []) {
  renderChatTitle(currentBrain?.conversationTitle);
  const atBottom = isChatAtBottom();
  const focusedTurnId = document.activeElement?.dataset.turnId;
  const hasTurns = turns.some(turn => !(turn.role === 'system'
    && ['conversation_starters', 'premise_deck'].includes(turn.activity_id || turn.activity?.activity_id)));
  // Steve is already peeking into the empty chat: leave him be, so his peek-in doesn't replay on every update.
  if (!hasTurns && emptyMascot && chatLog.firstChild === emptyMascot && chatLog.children.length === 1) return;
  chatLog.innerHTML = '';
  const traceIds = new Set(turns.map(turn => turn.trace_id));
  for (const id of turnCueCounts.keys()) {
    if (!traceIds.has(id)) turnCueCounts.delete(id);
  }
  const visibleTurns = turns.filter(turn => !(turn.role === 'system'
    && ['conversation_starters', 'premise_deck'].includes(turn.activity_id || turn.activity?.activity_id)));
  if (!visibleTurns.length) {
    // Keep the same peeking Steve across brain updates so his peek-in plays once instead of on every update.
    emptyMascot = chatMascot(document);
    chatLog.appendChild(emptyMascot);
    return;
  }

  const newestReply = visibleTurns.findLast(turn => turn.role === 'assistant' && String(turn.content || '').trim());
  for (const t of visibleTurns) {
    const bubble = document.createElement('article');
    const isEvent = t.role === 'system';
    bubble.className = `chat-bubble ${isEvent ? 'event' : t.role === 'assistant' ? 'assistant' : 'user'}`;
    if (t === newestReply && t.id != null && !doneOnStage.has(String(t.id))) {
      bubble.classList.add('is-on-stage');
      bubble.dataset.stageTurn = String(t.id);
      setTimeout(() => releaseStageReply(t.id), STAGE_SPEECH_WAIT_MS);
    }

    const head = document.createElement('div');
    head.className = 'chat-head';
    const who = document.createElement('strong');
    const activityName = t.activity?.label || 'Activity unknown';
    who.textContent = isEvent ? activityName : t.role === 'assistant' ? 'Steve' : 'You';
    who.title = t.role === 'assistant' ? `${activityName} · Reply pose: ${t.pose || 'neutral'}` : activityName;
    const ts = document.createElement('time');
    if (t.created_at) ts.dateTime = t.created_at;
    ts.textContent = t.created_at ? new Date(t.created_at).toLocaleTimeString() : '';
    head.append(who, ts);

    const body = document.createElement('div');
    body.className = 'chat-body';
    body.textContent = String(t.content || '');
    // A screenshot shared from this page shows as a thumbnail; the saved turn only keeps its marker.
    const thumb = t.role === 'user' && String(t.content || '').startsWith(SHOT_MARKER) ? shots.thumbnailFor(t.content) : null;
    if (thumb) {
      body.textContent = String(t.content).slice(SHOT_MARKER.length).trim();
      const img = document.createElement('img');
      img.className = 'chat-shot';
      img.src = thumb;
      img.alt = 'Screenshot you shared';
      body.prepend(img);
    }

    bubble.append(head, body);
    const turnReceipts = t.role === 'assistant' && t.trace_number != null ? tools.receiptsForTurn(t.trace_number) : [];
    for (const r of turnReceipts) {
      bubble.append(toolCard(document, r, { onReplay: from => rickroll.play(from) }));
    }
    let inspect;
    if (t.role === 'assistant' && t.trace_id) {
      inspect = document.createElement('button');
      inspect.type = 'button';
      inspect.className = 'turn-link chat-turn-link';
      inspect.dataset.turnId = t.trace_id;
      inspect.dataset.reaction = t.trace_reaction || '';
      inspect.dataset.effort = t.trace_thinking_effort || '';
      if (t.trace_reaction) inspect.dataset.feeling = feelingOf(t.trace_reaction);
      inspect.setAttribute('aria-controls', 'turn-drawer');
      inspect.setAttribute('aria-expanded', String(turnDrawer.shown?.id === t.trace_id));
      inspect.setAttribute('aria-description', `Show details for turn ${t.trace_number}`);
      const label = document.createElement('span');
      label.textContent = replyDetailsLabel(t.trace_reaction, turnCueCounts.get(t.trace_id), t.trace_thinking_effort);
      const arrow = document.createElement('span');
      arrow.textContent = '›';
      arrow.setAttribute('aria-hidden', 'true');
      inspect.append(label, arrow);
      inspect.addEventListener('click', () => {
        if (turnDrawer.shown?.id === t.trace_id) turnDrawer.close();
        else void turnDrawer.show({ id: t.trace_id, number: t.trace_number }, inspect);
      });
      bubble.append(inspect);
    }
    chatLog.appendChild(bubble);
    if (inspect && t.trace_id === focusedTurnId) inspect.focus({ preventScroll: true });
  }
  if (atBottom) scrollToLatest();
}

let emptyMascot = null;

// A new memory proposal from chat sends a star from his latest words to the Memory tab.
let seenProposals = null;
function flyNewMemories(items) {
  const ids = items.map(item => item.id);
  const fresh = newIds(seenProposals, ids);
  seenProposals = new Set(ids);
  if (!fresh.length) return;
  const words = !chatLive.hidden ? liveDialogue : [...chatLog.querySelectorAll('.chat-bubble.assistant')].at(-1);
  fresh.slice(0, 3).forEach((id, index) => setTimeout(() => sendToSky(sparkleOrigin(words || chatInput)), index * 260));
}

function renderProposals(items = []) {
  proposalCount.textContent = `${items.length} pending`;
  const summaryCount = document.getElementById('proposal-summary-count');
  if (summaryCount) summaryCount.textContent = String(items.length);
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
    approveBtn.dataset.sparkleClick = 'custom';
    approveBtn.textContent = 'Approve';
    approveBtn.addEventListener('click', () => reviewProposal(p.id, 'approved', sparkleOrigin(approveBtn)));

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
    memoryLinks = { links: data.links || [], merges: data.merges || [], replaced: data.replaced || [], dreams: data.dreams || [], retired: data.retired || [], findingLinks: Boolean(data.findingLinks), linkPass: data.linkPass || null };
    const aboutSteve = library.filter(item => item.about === 'steve').length;
    factsCount.textContent = `${library.length - aboutSteve} about you · ${aboutSteve} about Steve`;
    for (const [key, options] of [
      ['reaction', [...new Set(library.flatMap(item => memoryFeelings(item).feelings))].sort().map(id => [id, memoryLabel(id)])],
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
      && (!filters.reaction || memoryFeelings(item).feelings.includes(filters.reaction))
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
  const { feelings, fromMood } = memoryFeelings(memory);
  if (feelings.length) memoryInspectorText(inspector, 'p', `${fromMood ? 'Mood when saved' : 'Reactions'} · ${feelings.map(memoryLabel).join(', ')}`, 'subtext');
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
    failedChat = null;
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
  const requested = thinkingEffort.value;
  renderThinkingLevel();
  preferencesBusy = true;
  syncChatAvailability();
  chatError.textContent = '';
  try {
    const res = await fetch('/api/llm/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ thinkingEffort: requested }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save thinking preference.');
    if (data.brain?.llm?.thinkingEffort !== requested) throw new Error('Restart Steve’s server to save Thinking levels.');
    renderBrain(data.brain);
  } catch (err) {
    chatError.textContent = String(err);
  } finally {
    preferencesBusy = false;
    syncThinkingLevel();
    syncChatAvailability();
  }
}

function syncThinkingLevel() {
  const llm = currentBrain?.llm;
  if (!llm || preferencesBusy) return;
  thinkingEffort.value = llm.thinkingEffort ?? (llm.thinkingEnabled ? 'low' : 'none');
  renderThinkingLevel();
}

function renderThinkingLevel() {
  const option = thinkingEffort.selectedOptions?.[0];
  if (option) thinkingLevelNote.textContent = `${option.dataset.effort} · ${option.dataset.note}`;
}

function renderBrain(brain) {
  if (!brain) return;
  const latest = brain.stmTurns?.findLast(turn => turn.role === 'assistant' && turn.trace_id);
  if (latest) turnDrawer.followLatest({ id: latest.trace_id, number: latest.trace_number });
  steveSidebar.setBrain(brain);
  bedtime.render(brain.bedtime);
  if (!latest && currentBrain?.stmTurns?.some(turn => turn.trace_id)) turnDrawer.close({ focus: false });
  currentBrain = brain;
  if (latest) updateChatCueCount(latest.trace_id, brain.replyPlayback?.cues?.length);
  renderActivity(brain);

  if (brain.llm) {
    syncThinkingLevel();
    liveModelStatus.textContent = brain.llm.liveProvider === 'openai' ? 'OpenAI'
      : brain.llm.liveProvider === 'unsloth' ? 'Local fallback' : '—';
    if (!memorySettingsDraft.has('sleepThresholdTokens')) {
      llmThreshold.value = String(brain.llm.sleepThresholdTokens ?? llmThreshold.defaultValue);
    }
    if (!memorySettingsDraft.has('autoSleep')) toggleAutoSleep.checked = Boolean(brain.llm.autoSleep);
    syncMemorySettings();
  }
  lastReplyModel.textContent = brain.receipts?.find(receipt => receipt.kind === 'chat_turn')?.model || '—';

  tokenPressure.hidden = !brain.pressure;
  if (brain.pressure) {
    const { totalTokens, thresholdTokens, percent, sleepRecommended } = brain.pressure;
    const fillPercent = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
    const budget = totalTokens.toLocaleString() + ' / ' + thresholdTokens.toLocaleString() + ' tokens';
    // Styled as a little counter: what's used bright, out of the budget softer (Brad, 2026-12-10).
    const used = document.createElement('b');
    used.textContent = totalTokens.toLocaleString();
    pressureDetail.replaceChildren(used, ` / ${thresholdTokens.toLocaleString()} tokens`);
    pressureMeter.setAttribute('aria-valuenow', String(fillPercent));
    pressureMeter.setAttribute('aria-valuetext', budget);
    pressureFill.style.width = fillPercent + '%';
    tokenPressure.classList.toggle('warn', Boolean(sleepRecommended));
    if (pressureCat) {
      const state = pressureCatState(fillPercent, sleepRecommended);
      pressureCat.dataset.state = state;
      pressureCat.title = PRESSURE_CAT_TITLES[state];
      pressureCat.setAttribute('aria-label', PRESSURE_CAT_TITLES[state]);
    }
  }
  applyMoodTint(document.documentElement, brain.affect);
  flyNewMemories(brain.proposals || []);

  if (!chatInFlight) {
    renderChat(brain.stmTurns || []);
    const lastReply = brain.stmTurns?.findLast(turn => turn.role === 'assistant');
    const lastChat = lastReply && brain.receipts?.find(r => r.kind === 'chat_turn' && r.turnIds?.[1] === lastReply.id);
    if (recentReasoning?.turnId !== lastReply?.trace_id) recentReasoning = null;
    thinkingIsSummary = Boolean(recentReasoning);
    thinkingDraft = recentReasoning?.text || lastChat?.reasoningText || '';
    thinkingText.textContent = thinkingDraft;
    thinkingSummary.textContent = thinkingIsSummary ? 'Reasoning summary' : 'Local model thinking';
    thinkingPanel.hidden = !thinkingDraft;
  }
  renderProposals(brain.proposals || []);
  if (workspace.dataset.view === 'memory') reloadMemory();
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

async function sendChat({ openingContextId, retry } = {}) {
  if (chatInFlight || preferencesBusy || activityBusy || clearBusy || bedtime.locked) return;
  const isOpening = retry?.isOpening ?? (openingContextId !== undefined);
  const message = retry?.message ?? chatInput.value.trim();
  const speaker = retry?.speaker ?? (speakerInput.value.trim() || 'Brad');
  // A screenshot can be the whole message.
  const image = !retry && !isOpening ? shots.take(message) : null;
  if (!isOpening && !message && !image) return;
  const effort = thinkingEffort.value || 'none';
  const thinking = effort !== 'none';

  chatError.textContent = '';
  chatStatus.textContent = thinking ? 'Thinking…' : 'Replying…';
  failedChat = null;
  chatInFlight = true;
  if (!isOpening && !retry && sparkleOrigin(sendChatBtn)) {
    sparkleMotion(sendChatBtn, 'send-sticker-launch');
    burstFrom(sendChatBtn, { count: 8, speed: 65, size: 3, colors: ['#ffafd8', '#ffd8ef'] });
  }
  liveLabel.classList.remove('reply-first-star');
  // Paw prints wait for a reply; a swishing tail waits while he thinks. Both step aside when his words arrive.
  chatLive.classList.toggle('is-thinking', thinking);
  chatLive.classList.remove('has-words');
  let firstWords = true;
  syncChatAvailability();
  thinkingDraft = '';
  thinkingIsSummary = currentBrain?.llm?.liveProvider === 'openai';
  dialogueDraft = '';
  flushPreview();
  thinkingPanel.hidden = true;
  thinkingPanel.open = false;
  thinkingSummary.textContent = thinkingIsSummary ? 'Reasoning summary' : 'Local model thinking';
  liveUserLabel.textContent = 'You';
  liveUserBubble.hidden = isOpening;
  liveUser.textContent = isOpening ? '' : message;
  // On the chat's stage your message shows in the stage's own chat overlay, right away.
  if (!isOpening) chatStage?.echo?.(image ? `${SHOT_MARKER} ${message}`.trim() : message);
  if (image) {
    const img = document.createElement('img');
    img.className = 'chat-shot';
    img.src = image.data;
    img.alt = 'Screenshot you shared';
    liveUser.prepend(img);
  }
  liveLabel.textContent = thinking ? 'Steve · thinking…' : 'Steve · replying…';
  chatLive.hidden = false;
  chatLive.setAttribute('aria-busy', 'true');
  scrollToLatest();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(retry ? { retry_id: retry.id, speaker }
          : isOpening ? { opening_context_id: openingContextId } : { message, speaker }),
        ...(image && { image }),
        thinking_effort: effort,
        stream: true,
      }),
    });
    let data = null;
    if (res.ok && res.headers.get('content-type')?.includes('text/event-stream')) {
      for await (const event of readSseEvents(res.body)) {
        const update = JSON.parse(event.data);
        if (event.event === 'thinking') {
          thinkingIsSummary = update.source === 'summary';
          thinkingSummary.textContent = thinkingIsSummary ? 'Reasoning summary' : 'Local model thinking';
          thinkingDraft += update.delta || '';
          thinkingPanel.hidden = false;
          schedulePreview();
        } else if (event.event === 'dialogue') {
          dialogueDraft = update.text || '';
          if (firstWords && dialogueDraft.trim()) {
            firstWords = false;
            chatLive.classList.add('has-words');
            sparkleMotion(liveLabel, 'reply-first-star');
          }
          liveLabel.textContent = 'Steve · replying…';
          chatStatus.textContent = 'Replying…';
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
    if (data.reasoningSummary && data.traceId) recentReasoning = { turnId: data.traceId, text: data.reasoningSummary };
    chatInFlight = false;
    if (data.brain) renderBrain(data.brain);
    if (res.ok && data.ok) void tools.load({ quiet: true });
    if (!res.ok || !data.ok) {
      chatError.textContent = data.error || 'Chat turn returned an error.';
      chatStatus.textContent = 'Error';
      shots.restore(image);
      if (data.retryable && data.traceId) failedChat = { id: data.traceId, message, speaker, isOpening };
    } else {
      if (!isOpening && chatInput.value.trim() === message) chatInput.value = '';
      chatStatus.textContent = data.receipt?.finishReason === 'length'
        ? 'Reply reached its length limit'
        : '';
    }
  } catch (err) {
    chatError.textContent = String(err);
    chatStatus.textContent = 'Error';
    shots.restore(image);
  } finally {
    chatInFlight = false;
    flushPreview();
    chatLive.hidden = true;
    chatLive.setAttribute('aria-busy', 'false');
    const summaryLabel = thinkingIsSummary ? 'Reasoning summary' : 'Local model thinking';
    thinkingSummary.textContent = chatStatus.textContent === 'Error' ? `${summaryLabel} · interrupted` : summaryLabel;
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

async function celebrateMemoryApproval(factId, origin) {
  if (factId == null) return;
  await reloadMemory();
  sendToSky(origin, () => memoryGraph.approvalPoint(factId));
}

async function reviewProposal(id, decision, origin) {
  const res = await fetch('/api/proposals/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, decision }),
  });
  const data = await res.json();
  if (data.brain) renderBrain(data.brain);
  if (res.ok && data.ok && !data.replayed) void celebrateMemoryApproval(data.admittedFact?.id, origin);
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

function syncMemorySettings() {
  llmThreshold.disabled = toggleAutoSleep.disabled = memorySettingsSaving || !currentBrain?.llm;
  saveMemoryBtn.disabled = llmThreshold.disabled || !memorySettingsDraft.size;
}

function editMemorySetting(key, value) {
  if (value === currentBrain?.llm?.[key]) memorySettingsDraft.delete(key);
  else memorySettingsDraft.set(key, value);
  memorySettingsStatus.textContent = '';
  syncMemorySettings();
}

async function saveMemorySettings(event) {
  event.preventDefault();
  if (saveMemoryBtn.disabled) return;
  memorySettingsSaving = true;
  syncMemorySettings();
  memorySettingsStatus.textContent = 'Saving…';
  try {
    const res = await fetch('/api/llm/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(memorySettingsDraft)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save memory settings.');
    memorySettingsDraft.clear();
    renderBrain(data.brain);
    memorySettingsStatus.textContent = 'Saved';
  } catch (err) {
    memorySettingsStatus.textContent = err.message;
  } finally {
    memorySettingsSaving = false;
    syncMemorySettings();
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
    sendWs({ type: 'hello', role: 'controls', focused: document.hasFocus() });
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
      renderState(msg.state);
      renderBrain(msg.brain);
      void refreshStageAssets();
      return;
    }

    if (msg.type === 'stage_set' || msg.type === 'stage_prop') {
      void refreshStageAssets();
      return;
    }

    if (msg.type === 'state_update' || msg.type === 'presence') {
      renderState(msg.state);
      return;
    }

    if (msg.type === 'brain_update') {
      renderBrain(msg.brain);
      return;
    }

    if (msg.type === 'behavior_update') {
      behavior.updated(msg);
      steveSidebar.setPlayback(msg.id, msg.playback);
      turnDrawer.setPlayback(msg.id, msg.playback);
      updateChatCueCount(msg.id, msg.playback?.cues?.length);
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

    if (msg.type === 'deck_draw') {
      void starterControls.drawNext();
      return;
    }

    if (msg.type === 'error') {
      manualPoseStatus.textContent = msg.error || 'Command rejected.';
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
window.addEventListener('focus', () => sendWs({ type: 'deck_focus' }));
sendChatBtn.addEventListener('click', () => sendChat());
retryChatBtn.addEventListener('click', () => { if (failedChat) return sendChat({ retry: failedChat }); });
saveExchange.addEventListener('click', () => clearChat('saved_for_training'));
binExchange.addEventListener('click', () => clearChat('binned'));
thinkingEffort.addEventListener('change', setThinking);
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChat();
  }
});

llmThreshold.addEventListener('input', () => editMemorySetting('sleepThresholdTokens', llmThreshold.valueAsNumber));
toggleAutoSleep.addEventListener('change', () => editMemorySetting('autoSleep', toggleAutoSleep.checked));
memoryPreferences.addEventListener('submit', saveMemorySettings);
syncMemorySettings();

burstBtn.addEventListener('click', () => {
  sendWs({ type: 'trigger_burst', kind: 'fireworks_joy' });
});

resetBtn.addEventListener('click', () => {
  manualPoseStatus.textContent = '';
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
// Talk to Steve from the stage window itself, so the cockpit can stay on whatever you are tuning.
toggleChatBox.addEventListener('change', () => {
  sendWs({ type: 'set_stage', patch: { showChatBox: toggleChatBox.checked } });
});
// The bottom-left song title on the stage; the "Enable Whimsy audio" prompt still shows when the music needs a click.
toggleMusicTitle.addEventListener('change', () => {
  sendWs({ type: 'set_stage', patch: { showMusicTitle: toggleMusicTitle.checked } });
});

window.addEventListener('keydown', (event) => {
  if (workspace.dataset.view !== 'reactions' || !poseSettings.open ||
      event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      event.target?.closest?.('textarea, input, select, [contenteditable]:not([contenteditable="false"]), dialog[open]')) {
    return;
  }
  if (event.key === 'Escape' || event.key === '0') {
    manualPoseStatus.textContent = '';
    sendWs({ type: 'reset_neutral', source: 'human-hotkey' });
    return;
  }
  const num = Number(event.key);
  if (num >= 1 && num <= 9 && poseOrder[num - 1]) {
    triggerPose(poseOrder[num - 1]);
  }
});

const castSteveBtn = document.getElementById('cast-steve');
const castRoster = [
  {
    id: 'girl',
    label: 'Girl',
    url: '/assets/girl.vrm',
    position: null,
    btn: document.getElementById('cast-girl'),
    clearBtn: document.getElementById('cast-girl-clear'),
    onStage: false,
  },
  {
    id: 'carol',
    label: 'Carol',
    url: '/outfits/Carol_from_Payroll.vrm',
    position: null,
    btn: document.getElementById('cast-carol'),
    clearBtn: document.getElementById('cast-carol-clear'),
    onStage: false,
  },
];

function syncCastBar(activeActor) {
  performanceControls.setActor(activeActor);
  castSteveBtn?.classList.toggle('active', activeActor === 'steve');
  castSteveBtn?.setAttribute('aria-pressed', String(activeActor === 'steve'));
  for (const member of castRoster) {
    member.btn?.classList.toggle('active', activeActor === member.id);
    member.btn?.setAttribute('aria-pressed', String(activeActor === member.id));
    if (member.btn) member.btn.textContent = member.onStage ? member.label : `+ ${member.label}`;
    if (member.clearBtn) member.clearBtn.hidden = !member.onStage;
  }
}

castSteveBtn?.addEventListener('click', () => syncCastBar('steve'));
for (const member of castRoster) {
  member.btn?.addEventListener('click', () => {
    if (!member.onStage) {
      sendWs({ type: 'cast_stage', action: 'spawn', actorId: member.id, url: member.url, position: member.position, style: null });
      member.onStage = true;
    }
    syncCastBar(member.id);
  });
  member.clearBtn?.addEventListener('click', () => {
    sendWs({ type: 'cast_stage', action: 'clear', actorId: member.id });
    member.onStage = false;
    syncCastBar('steve');
  });
}

const stageSetSelect = document.getElementById('stage-set-select');
const stagePropSelect = document.getElementById('stage-prop-select');
const stageAnchorSelect = document.getElementById('stage-anchor-select');
const stagePropSpawnBtn = document.getElementById('stage-prop-spawn');
const stagePropClearBtn = document.getElementById('stage-prop-clear');
const stageActivePropsEl = document.getElementById('stage-active-props');
const stagePropsSummary = document.getElementById('stage-props-summary');

let stageSetCatalog = [];
let stagePropCatalog = [];
let stageActiveSet = null;
let stageActiveProps = [];

function renderStageAnchors(setDef) {
  if (!stageAnchorSelect) return;
  const prev = stageAnchorSelect.value;
  stageAnchorSelect.innerHTML = '';
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = '(Default position)';
  stageAnchorSelect.appendChild(defaultOpt);
  for (const anchor of setDef?.anchors || []) {
    const opt = document.createElement('option');
    opt.value = anchor;
    opt.textContent = anchor.replace(/^Anchor_/, '');
    stageAnchorSelect.appendChild(opt);
  }
  if (prev && [...stageAnchorSelect.options].some(o => o.value === prev)) {
    stageAnchorSelect.value = prev;
  }
}

function renderStageAssetControls() {
  if (stageSetSelect) {
    stageSetSelect.innerHTML = '';
    for (const s of stageSetCatalog) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.nodeId ? `${s.name} (${s.nodeId})` : s.name;
      stageSetSelect.appendChild(opt);
    }
    if (stageActiveSet?.id) stageSetSelect.value = stageActiveSet.id;
  }
  renderStageAnchors(stageActiveSet);

  if (stagePropSelect && !stagePropSelect.options.length) {
    for (const p of stagePropCatalog) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.name} (${p.nodeId})`;
      stagePropSelect.appendChild(opt);
    }
  }

  if (stagePropsSummary) {
    const setName = stageActiveSet?.name || 'Hostage Studio';
    stagePropsSummary.textContent = `${setName} · ${stageActiveProps.length} prop${stageActiveProps.length === 1 ? '' : 's'} active`;
  }

  if (stageActivePropsEl) {
    stageActivePropsEl.innerHTML = '';
    for (const prop of stageActiveProps) {
      const group = document.createElement('div');
      group.className = 'cast-pill-group';

      const pill = document.createElement('span');
      pill.className = 'cast-pill active';
      const anchorLabel = prop.anchor ? ` @ ${prop.anchor.replace(/^Anchor_/, '')}` : '';
      pill.textContent = `${prop.name}${anchorLabel}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'cast-clear';
      removeBtn.textContent = '×';
      removeBtn.title = `Remove ${prop.name}`;
      removeBtn.addEventListener('click', async () => {
        await fetch('/api/stage/props', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'remove', propId: prop.propId }),
        });
        void refreshStageAssets();
      });

      group.append(pill, removeBtn);
      stageActivePropsEl.appendChild(group);
    }
  }
}

async function refreshStageAssets() {
  try {
    const [setsRes, propsRes] = await Promise.all([
      fetch('/api/stage/sets').then(r => r.json()),
      fetch('/api/stage/props').then(r => r.json()),
    ]);
    if (setsRes?.ok) {
      stageSetCatalog = setsRes.catalog || [];
      stageActiveSet = setsRes.active || null;
    }
    if (propsRes?.ok) {
      stagePropCatalog = propsRes.catalog || [];
      stageActiveProps = propsRes.active || [];
    }
    renderStageAssetControls();
  } catch (err) {
    console.warn('Failed to load stage assets:', err);
  }
}

stageSetSelect?.addEventListener('change', async () => {
  const setId = stageSetSelect.value;
  if (!setId) return;
  await fetch('/api/stage/sets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ setId }),
  });
  await fetch('/api/stage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ background: 'room' }),
  });
  void refreshStageAssets();
});

stagePropSpawnBtn?.addEventListener('click', async () => {
  const propId = stagePropSelect?.value;
  if (!propId) return;
  const anchor = stageAnchorSelect?.value || undefined;
  await fetch('/api/stage/props', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'spawn', propId, anchor }),
  });
  void refreshStageAssets();
});

stagePropClearBtn?.addEventListener('click', async () => {
  await fetch('/api/stage/props', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'clear' }),
  });
  void refreshStageAssets();
});

connectWebSocket();
