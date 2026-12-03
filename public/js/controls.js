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
const chatStatus = document.getElementById('chat-status');
const chatError = document.getElementById('chat-error');
const speakerInput = document.getElementById('speaker-input');
const chatInput = document.getElementById('chat-input');
const sendChatBtn = document.getElementById('send-chat-btn');
const modeButtons = Array.from(document.querySelectorAll('[data-chat-mode]'));
const thinkingOptions = document.getElementById('thinking-options');
const thinkingToggle = document.getElementById('toggle-thinking');
const thinkingPanel = document.getElementById('thinking-panel');
const thinkingSummary = document.getElementById('thinking-summary');
const thinkingText = document.getElementById('thinking-text');
const chatLive = document.getElementById('chat-live');
const liveUser = document.getElementById('live-user');
const liveLabel = document.getElementById('live-label');
const liveDialogue = document.getElementById('live-dialogue');

// Stage & LLM
const llmStatus = document.getElementById('llm-status');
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
const proposalsList = document.getElementById('proposals-list');
const factsCount = document.getElementById('facts-count');
const factsList = document.getElementById('facts-list');
const factKeyInput = document.getElementById('fact-key-input');
const factValInput = document.getElementById('fact-val-input');
const addFactBtn = document.getElementById('add-fact-btn');
const dreamsList = document.getElementById('dreams-list');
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
  sendChatBtn.disabled = chatInFlight || preferencesBusy;
  chatInput.disabled = chatInFlight;
  thinkingToggle.disabled = chatInFlight || preferencesBusy;
  for (const btn of modeButtons) btn.disabled = chatInFlight || preferencesBusy;
}

function flushPreview() {
  if (previewFrame !== null) cancelAnimationFrame(previewFrame);
  previewFrame = null;
  liveDialogue.textContent = dialogueDraft;
  thinkingText.textContent = thinkingDraft;
  thinkingText.scrollTop = thinkingText.scrollHeight;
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

// Tabs
for (const btn of document.querySelectorAll('.tab-btn')) {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    for (const b of document.querySelectorAll('.tab-btn')) {
      b.classList.toggle('active', b === btn);
    }
    for (const pane of document.querySelectorAll('.tab-pane')) {
      pane.classList.toggle('active', pane.id === `tab-${target}`);
    }
  });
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
  chatLog.innerHTML = '';
  if (!turns.length) {
    const empty = document.createElement('div');
    empty.className = 'chat-empty';
    empty.textContent = 'No active STM turns yet. Say hey to Steve below!';
    chatLog.appendChild(empty);
    return;
  }

  for (const t of turns) {
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${t.role === 'assistant' ? 'assistant' : 'user'}`;

    const head = document.createElement('div');
    head.className = 'chat-head';
    const who = document.createElement('strong');
    who.textContent = t.role === 'assistant' ? `Steve (${t.pose || 'neutral'})` : 'You';
    const ts = document.createElement('span');
    ts.textContent = t.created_at ? new Date(t.created_at).toLocaleTimeString() : '';
    head.append(who, ts);

    const body = document.createElement('div');
    body.className = 'chat-body';
    body.textContent = String(t.content || '');

    bubble.append(head, body);
    chatLog.appendChild(bubble);
  }
  chatLog.scrollTop = chatLog.scrollHeight;
}

function renderProposals(items = []) {
  proposalCount.textContent = `${items.length} pending`;
  proposalsList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'No pending memory proposals.';
    proposalsList.appendChild(empty);
    return;
  }

  for (const p of items) {
    const row = document.createElement('div');
    row.className = 'item-row';

    const top = document.createElement('div');
    top.className = 'item-top';
    const key = document.createElement('strong');
    key.textContent = p.proposed_key;
    const prov = document.createElement('span');
    prov.className = 'muted';
    prov.textContent = `${p.category} · ${p.provenance}`;
    top.append(key, prov);

    const fact = document.createElement('div');
    fact.textContent = p.fact;

    const actions = document.createElement('div');
    actions.className = 'row';
    const approveBtn = document.createElement('button');
    approveBtn.className = 'btn sm primary';
    approveBtn.textContent = 'Approve';
    approveBtn.addEventListener('click', () => reviewProposal(p.id, 'approved'));

    const rejectBtn = document.createElement('button');
    rejectBtn.className = 'btn sm';
    rejectBtn.textContent = 'Reject';
    rejectBtn.addEventListener('click', () => reviewProposal(p.id, 'rejected'));

    actions.append(approveBtn, rejectBtn);
    row.append(top, fact, actions);
    proposalsList.appendChild(row);
  }
}

function renderFacts(items = []) {
  factsCount.textContent = `${items.length} active`;
  factsList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'No admitted LTM facts yet.';
    factsList.appendChild(empty);
    return;
  }

  for (const f of items) {
    const row = document.createElement('div');
    row.className = 'item-row';

    const top = document.createElement('div');
    top.className = 'item-top';
    const left = document.createElement('span');
    const keyEl = document.createElement('strong');
    keyEl.textContent = `#${f.id} ${f.key}`;
    const meta = document.createElement('span');
    meta.className = 'muted';
    meta.textContent = ` · ${f.provenance}`;
    left.append(keyEl, meta);

    const supBtn = document.createElement('button');
    supBtn.className = 'btn sm';
    supBtn.textContent = 'Supersede';
    supBtn.addEventListener('click', () => supersedeFact(f.id));

    top.append(left, supBtn);

    const body = document.createElement('div');
    body.textContent = f.fact;

    row.append(top, body);
    factsList.appendChild(row);
  }
}

function renderDreams(items = []) {
  dreamsList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'No sleep/dream consolidations recorded yet.';
    dreamsList.appendChild(empty);
    return;
  }

  for (const d of items) {
    const row = document.createElement('div');
    row.className = 'item-row';
    const top = document.createElement('div');
    top.className = 'item-top';
    const title = document.createElement('strong');
    title.textContent = d.dream_file;
    const count = document.createElement('span');
    count.className = 'muted';
    count.textContent = `${d.turn_count} turns`;
    top.append(title, count);

    const sum = document.createElement('div');
    sum.textContent = d.summary;
    row.append(top, sum);
    dreamsList.appendChild(row);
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
      const modeTag = r.mode ? `${String(r.mode).toUpperCase()} · ` : '';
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

let activeChatMode = 'stream';

function renderChatMode(mode) {
  activeChatMode = mode === 'collab' ? 'collab' : 'stream';
  thinkingOptions.hidden = activeChatMode !== 'collab';
  thinkingPanel.hidden = activeChatMode !== 'collab' || !thinkingDraft;
  for (const btn of modeButtons) {
    btn.classList.toggle('active', btn.dataset.chatMode === activeChatMode);
  }
  chatInput.placeholder =
    activeChatMode === 'collab'
      ? 'Brainstorm stream ideas, prompts, or architecture with Steve…'
      : 'Say something on stream and press Enter…';
}

async function setChatMode(mode) {
  if (chatInFlight || preferencesBusy) return;
  const target = mode === 'collab' ? 'collab' : 'stream';
  const previous = activeChatMode;
  preferencesBusy = true;
  syncChatAvailability();
  renderChatMode(target);
  chatStatus.textContent = target === 'collab' ? 'Mode: Collab' : 'Mode: Stream';
  try {
    const res = await fetch('/api/llm/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatMode: target }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save conversation mode.');
    if (data.brain) renderBrain(data.brain);
  } catch (err) {
    renderChatMode(previous);
    chatError.textContent = String(err);
  } finally {
    preferencesBusy = false;
    syncChatAvailability();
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
      body: JSON.stringify({ collabThinking: requested }),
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

  if (brain.llm) {
    renderChatMode(brain.llm.chatMode);
    thinkingToggle.checked = brain.llm.collabThinking !== false;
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
    const lastChat = brain.receipts?.find(r => r.kind === 'chat_turn');
    thinkingDraft = lastChat?.reasoningText || '';
    thinkingText.textContent = thinkingDraft;
    thinkingSummary.textContent = 'Steve’s thinking';
    thinkingPanel.hidden = activeChatMode !== 'collab' || !thinkingDraft;
  }
  renderProposals(brain.proposals || []);
  renderFacts(brain.facts || []);
  renderDreams(brain.dreams || []);
  renderReceipts(brain.receipts || []);
  identityPreview.value = brain.identityContext || '';
}

async function sendChat() {
  if (chatInFlight || preferencesBusy) return;
  const message = chatInput.value.trim();
  if (!message) return;
  const thinking = activeChatMode === 'collab' && thinkingToggle.checked;

  chatError.textContent = '';
  chatStatus.textContent = thinking ? 'Thinking…' : 'Replying…';
  chatInFlight = true;
  syncChatAvailability();
  thinkingDraft = '';
  dialogueDraft = '';
  flushPreview();
  thinkingPanel.hidden = !thinking;
  thinkingPanel.open = false;
  thinkingSummary.textContent = 'Steve is thinking…';
  liveUser.textContent = message;
  liveLabel.textContent = thinking ? 'Steve · thinking…' : 'Steve · replying…';
  chatLive.hidden = false;
  chatLive.setAttribute('aria-busy', 'true');

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        speaker: speakerInput.value.trim() || 'Brad',
        mode: activeChatMode,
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
      chatInput.value = '';
      chatStatus.textContent = data.receipt?.finishReason === 'length'
        ? `Reply reached its length limit (${data.pose} · ${data.gateDecision})`
        : `Replied (${data.pose} · ${data.gateDecision})`;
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
    thinkingPanel.hidden = activeChatMode !== 'collab' || !thinkingDraft;
    if (currentBrain) renderChat(currentBrain.stmTurns || []);
    syncChatAvailability();
    chatInput.focus();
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

    if (msg.type === 'error') {
      aiError.textContent = msg.error || 'Command rejected.';
    }
  });

  ws.addEventListener('close', () => {
    connDot.className = 'dot err';
    connText.textContent = 'Reconnecting…';
    setTimeout(connectWebSocket, 1500);
  });
}

sendChatBtn.addEventListener('click', sendChat);
thinkingToggle.addEventListener('change', setThinking);
for (const btn of modeButtons) {
  btn.addEventListener('click', () => {
    setChatMode(btn.dataset.chatMode);
  });
}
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
  if (event.target && ['TEXTAREA', 'INPUT', 'SELECT'].includes(event.target.tagName)) {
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
