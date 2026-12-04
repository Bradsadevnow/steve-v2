import { readSseEvents } from './sse.js';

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
const activityDraw = document.getElementById('activity-draw');
const activityResend = document.getElementById('activity-resend');
const steveOpensOption = document.getElementById('steve-opens-option');
const steveOpens = document.getElementById('steve-opens');
const drawFirstLabel = document.getElementById('draw-first-label');
const drawNextLabel = document.getElementById('draw-next-label');
const drawOrder = document.getElementById('draw-order');
const drawOrderOptions = document.getElementById('draw-order-options');
const drawOrderStatus = document.getElementById('draw-order-status');
const activityEnd = document.getElementById('activity-end');
const activityReset = document.getElementById('activity-reset');
const activityLabel = document.getElementById('activity-label');
const activityContext = document.getElementById('activity-context');
const activityChallenge = document.getElementById('activity-challenge');
const activityError = document.getElementById('activity-error');
const managePremises = document.getElementById('manage-premises');
const challengePanel = document.getElementById('challenge-panel');
const challengeForm = document.getElementById('challenge-form');
const challengeInput = document.getElementById('challenge-input');
let activityBusy = false;
let clearBusy = false;
const thinkingToggle = document.getElementById('toggle-thinking');
const thinkingPanel = document.getElementById('thinking-panel');
const thinkingSummary = document.getElementById('thinking-summary');
const thinkingText = document.getElementById('thinking-text');
const chatLive = document.getElementById('chat-live');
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

// Memory & Dream
const pressureDetail = document.getElementById('pressure-detail');
const pressureFill = document.getElementById('pressure-fill');
const sleepStatus = document.getElementById('sleep-status');
const sleepBtn = document.getElementById('sleep-btn');
const proposalCount = document.getElementById('proposal-count');
const navProposalBadge = document.getElementById('nav-proposal-badge');
const proposalsList = document.getElementById('proposals-list');
const factsCount = document.getElementById('facts-count');
const factsList = document.getElementById('facts-list');
const factKeyInput = document.getElementById('fact-key-input');
const factValInput = document.getElementById('fact-val-input');
const addFactBtn = document.getElementById('add-fact-btn');
const dreamsList = document.getElementById('dreams-list');
const identityDossier = document.getElementById('identity-dossier');
const identityPreview = document.getElementById('identity-preview');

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
  activityResend.disabled = sendChatBtn.disabled;
  saveExchange.disabled = binExchange.disabled = sendChatBtn.disabled || !currentBrain?.stmTurns?.length || Boolean(currentBrain.sleepRunning);
  chatInput.disabled = chatInFlight;
  thinkingToggle.disabled = chatInFlight || preferencesBusy;
  const deckAvailable = currentBrain?.activities?.some(def => def.id === 'premise_deck');
  activityDraw.disabled = !deckAvailable || activityBusy || clearBusy || (opensOnDraw() && (chatInFlight || preferencesBusy));
  activityEnd.disabled = activityReset.disabled = activityBusy || clearBusy;
  steveOpens.disabled = activityBusy;
}

function opensOnDraw() {
  return !steveOpensOption.hidden && steveOpens.checked;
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

function triggerPose(poseId) {
  sendWs({ type: 'set_pose', pose: poseId, source: 'human' });
}

const workspace = document.getElementById('workspace');
const conversation = document.getElementById('conversation');
const deckPanel = document.getElementById('deck-panel');
const memoryPanel = document.getElementById('memory-panel');
const settingsPanel = document.getElementById('settings-panel');
const stageSettings = document.getElementById('stage-settings');
const viewButtons = document.querySelectorAll('.view-btn');

function showView(view) {
  const atBottom = conversation.hidden || isChatAtBottom();
  workspace.dataset.view = view;
  conversation.hidden = view !== 'chat' && view !== 'deck';
  memoryPanel.hidden = view !== 'memory';
  settingsPanel.hidden = view !== 'settings';
  deckPanel.hidden = view !== 'deck';
  for (const button of viewButtons) {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (atBottom && !conversation.hidden) scrollToLatest();
}

for (const button of viewButtons) {
  button.addEventListener('click', () => showView(button.dataset.view));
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
  if (!turns.length) {
    const empty = document.createElement('div');
    empty.className = 'chat-empty';
    empty.textContent = 'Say hey to Steve.';
    chatLog.appendChild(empty);
    return;
  }

  for (const t of turns) {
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
    empty.className = 'memory-empty';
    empty.textContent = '✦ All caught up — no pending memory proposals.';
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
    approveBtn.addEventListener('click', () => reviewProposal(p.id, 'approved'));

    const rejectBtn = document.createElement('button');
    rejectBtn.className = 'btn sm quiet';
    rejectBtn.textContent = 'Reject';
    rejectBtn.addEventListener('click', () => reviewProposal(p.id, 'rejected'));

    actions.append(approveBtn, rejectBtn);
    row.append(top, fact);
    if (p.rationale) {
      const rat = document.createElement('div');
      rat.className = 'memory-rationale';
      rat.textContent = `Why: ${p.rationale}`;
      row.append(rat);
    }
    row.append(actions);
    proposalsList.appendChild(row);
  }
}

function renderFacts(items = []) {
  factsCount.textContent = `${items.length} active`;
  factsList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'memory-empty';
    empty.textContent = '◈ No admitted long-term facts yet.';
    factsList.appendChild(empty);
    return;
  }

  for (const f of items) {
    const row = document.createElement('div');
    row.className = 'item-row memory-item fact-item';

    const top = document.createElement('div');
    top.className = 'item-top';
    const left = document.createElement('span');
    left.className = 'row';
    const keyEl = document.createElement('span');
    keyEl.className = 'memory-key-badge memory-key-badge--cyan';
    keyEl.textContent = f.key;
    const meta = document.createElement('span');
    meta.className = 'memory-meta-tag';
    meta.textContent = `#${f.id} · ${f.provenance}`;
    left.append(keyEl, meta);

    const supBtn = document.createElement('button');
    supBtn.className = 'btn sm quiet';
    supBtn.textContent = 'Supersede';
    supBtn.addEventListener('click', () => supersedeFact(f.id));

    top.append(left, supBtn);

    const body = document.createElement('div');
    body.className = 'memory-item-body';
    body.textContent = f.fact;

    row.append(top, body);
    factsList.appendChild(row);
  }
}

function renderDreams(items = []) {
  dreamsList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'memory-empty';
    empty.textContent = '✧ No sleep/dream consolidations recorded yet.';
    dreamsList.appendChild(empty);
    return;
  }

  for (const d of items) {
    const row = document.createElement('div');
    row.className = 'item-row memory-item dream-item';
    const top = document.createElement('div');
    top.className = 'item-top';
    const title = document.createElement('span');
    title.className = 'memory-key-badge memory-key-badge--violet';
    title.textContent = d.dream_file;
    const count = document.createElement('span');
    count.className = 'memory-meta-tag';
    count.textContent = `${d.turn_count} turns`;
    top.append(title, count);

    const sum = document.createElement('div');
    sum.className = 'memory-item-body';
    sum.textContent = d.summary;
    row.append(top, sum);
    dreamsList.appendChild(row);
  }
}

function renderIdentityDossier(markdown = '') {
  if (!identityDossier) return;
  identityDossier.innerHTML = '';
  const raw = String(markdown || '').trim();
  if (!raw) {
    const empty = document.createElement('div');
    empty.className = 'memory-empty';
    empty.textContent = '◈ No identity notes loaded yet.';
    identityDossier.appendChild(empty);
    return;
  }

  const sections = [];
  let current = { heading: 'Core Identity', lines: [] };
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
  const activity = brain.activity;
  if (!activity) return;
  const inDeck = activity.activity_id === 'premise_deck';
  const data = inDeck ? activity.context.data : null;
  const hasCard = Boolean(data?.premise_id);
  const deck = brain.activities?.find(def => def.id === 'premise_deck');
  const supportsTestOrder = deck?.version >= 2;
  managePremises.hidden = !(deck?.version >= 3);
  steveOpensOption.hidden = !deck?.canOpen;
  activityResend.hidden = !hasCard || !deck?.canOpen;
  syncChatAvailability();
  drawFirstLabel.hidden = hasCard;
  drawNextLabel.hidden = !hasCard;
  drawOrder.disabled = activityBusy;
  drawOrderOptions.hidden = inDeck || !supportsTestOrder;
  drawOrderStatus.hidden = !inDeck && supportsTestOrder;
  drawOrderStatus.textContent = supportsTestOrder
    ? (data?.draw_order === 'test' ? 'Test order' : 'Shuffle')
    : 'Restart Steve to enable test order.';
  activityEnd.hidden = !inDeck;
  activityReset.hidden = !inDeck;
  activityLabel.hidden = activity.activity_id === 'open_conversation';
  activityLabel.textContent = activity.label;
  activityLabel.title = inDeck && hasCard ? data.premise : activity.label;
  activityContext.textContent = hasCard ? data.premise : 'Draw a card to give Steve something ridiculous to defend.';
  activityChallenge.hidden = !data?.challenge;
  activityChallenge.textContent = data?.challenge ? `Challenge: ${data.challenge}` : '';
  challengePanel.hidden = !hasCard;
  if (!hasCard) {
    challengePanel.open = false;
    challengeInput.value = '';
  }
}

async function changeActivity(...requests) {
  if (activityBusy || clearBusy || !currentBrain?.activity) return false;
  activityBusy = true;
  syncChatAvailability();
  activityError.textContent = '';
  activityError.hidden = true;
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
    activityError.textContent = err.message || String(err);
    activityError.hidden = false;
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

async function drawPremise() {
  const autoOpen = opensOnDraw();
  if (autoOpen && (chatInFlight || preferencesBusy)) return;
  const start = { activity_id: 'premise_deck', payload: { order: drawOrder.value } };
  const draw = { action: 'draw' };
  const inDeck = currentBrain?.activity?.activity_id === 'premise_deck';
  const activity = await (inDeck ? changeActivity(draw) : changeActivity(start, draw));
  if (activity) {
    challengePanel.open = false;
    challengeInput.value = '';
    if (autoOpen) await sendChat({ openingContextId: activity.activity_context_id });
    else if (!chatInFlight && workspace.dataset.view === 'deck') chatInput.focus();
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
  currentBrain = brain;
  renderActivity(brain);

  if (brain.llm) {
    thinkingToggle.checked = brain.llm.thinkingEnabled === true;
    liveModelStatus.hidden = brain.llm.liveProvider !== 'openai';
    liveModelStatus.textContent = liveModelStatus.hidden ? '' : 'OpenAI handles live chat and stage voice. Unsloth handles Sleep.';
  }

  if (brain.llm && !llmFormInitialized) {
    llmFormInitialized = true;
    llmBaseUrl.value = brain.llm.baseUrl || 'http://127.0.0.1:8888/v1';
    llmModel.value = brain.llm.model || '';
    llmThreshold.value = String(brain.llm.sleepThresholdTokens || 3200);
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

  sleepBtn.disabled = Boolean(brain.sleepRunning);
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
  renderFacts(brain.facts || []);
  renderDreams(brain.dreams || []);
  renderReceipts(brain.receipts || []);
  identityPreview.value = brain.identityContext || '';
  renderIdentityDossier(brain.identityContext || '');
}

async function sendChat({ openingContextId } = {}) {
  if (chatInFlight || preferencesBusy || activityBusy || clearBusy) return;
  const isOpening = openingContextId !== undefined;
  const message = isOpening ? 'Steve opens the round.' : chatInput.value.trim();
  if (!message) return;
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
  liveUserLabel.textContent = isOpening ? 'Premise Deck' : 'You';
  liveUser.textContent = message;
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
        if (event.event === 'thinking') {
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
    syncChatAvailability();
    if (!conversation.hidden) chatInput.focus();
  }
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

async function addManualFact() {
  const key = factKeyInput.value.trim();
  const fact = factValInput.value.trim();
  if (!key || !fact) return;
  const res = await fetch('/api/facts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, fact, category: 'operator' }),
  });
  const data = await res.json();
  if (data.ok) {
    factKeyInput.value = '';
    factValInput.value = '';
  }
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
    sleepBtn.disabled = false;
  }
}

async function saveLlmSettings(statusText = 'Saved') {
  const patch = {
    baseUrl: llmBaseUrl.value.trim(),
    model: llmModel.value.trim(),
    sleepThresholdTokens: Number(llmThreshold.value) || 3200,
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
let stageVoiceEnabled = false;
let stageVoiceReady = false;

function renderStageVoiceButton() {
  cockpitVoiceBtn.disabled = !stageVoiceReady;
  cockpitVoiceBtn.textContent = stageVoiceEnabled ? 'Stage Voice: On' : 'Stage Voice: Off';
  cockpitVoiceBtn.classList.toggle('voice-enabled', stageVoiceEnabled);
  cockpitVoiceBtn.setAttribute('aria-pressed', String(stageVoiceEnabled));
  cockpitVoiceBtn.title = stageVoiceReady
    ? 'Mute or unmute Steve’s voice on /stage'
    : 'Enable Steve audio on /stage first (so StreamYard hears it)';
}

cockpitVoiceBtn.addEventListener('click', () => {
  if (!stageVoiceReady) return;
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

    if (msg.type === 'stage_voice_state') {
      stageVoiceEnabled = msg.enabled === true;
      stageVoiceReady = msg.stageReady === true;
      renderStageVoiceButton();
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
    connDot.className = 'dot err';
    connText.textContent = 'Reconnecting…';
    stageVoiceEnabled = false;
    stageVoiceReady = false;
    renderStageVoiceButton();
    setTimeout(connectWebSocket, 1500);
  });
}

const openerPreference = 'steve-premise-opener';
try {
  const saved = window.localStorage.getItem(openerPreference);
  if (saved !== null) steveOpens.checked = saved === 'on';
} catch { /* The toggle still works if this browser blocks storage. */ }

pttBtn.addEventListener('click', () => togglePtt());
sendChatBtn.addEventListener('click', () => sendChat());
saveExchange.addEventListener('click', () => clearChat('saved_for_training'));
binExchange.addEventListener('click', () => clearChat('binned'));
thinkingToggle.addEventListener('change', setThinking);
steveOpens.addEventListener('change', () => {
  try { window.localStorage.setItem(openerPreference, steveOpens.checked ? 'on' : 'off'); } catch { /* Optional preference. */ }
  syncChatAvailability();
});
activityDraw.addEventListener('click', drawPremise);
activityResend.addEventListener('click', () => {
  if (activityResend.hidden || activityResend.disabled) return;
  const openingContextId = currentBrain?.activity?.activity_context_id;
  if (openingContextId) return sendChat({ openingContextId });
});
activityEnd.addEventListener('click', () => changeActivity({ end: true }));
activityReset.addEventListener('click', () => {
  const activity = currentBrain?.activity;
  if (activity?.activity_id !== 'premise_deck') return;
  const order = activity.context.data?.draw_order;
  return changeActivity({ activity_id: 'premise_deck', payload: { order } });
});
challengeForm.addEventListener('submit', async event => {
  event.preventDefault();
  const text = challengeInput.value.trim();
  if (text && await changeActivity({ action: 'challenge', payload: { text } })) {
    challengePanel.open = false;
    challengeInput.value = '';
    if (!chatInFlight && workspace.dataset.view === 'deck') chatInput.focus();
  }
});
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChat();
  }
});

addFactBtn.addEventListener('click', addManualFact);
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
