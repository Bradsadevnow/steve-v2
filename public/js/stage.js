import { SteveStageRuntime } from '/js/vrm-runtime.js';

const canvas = document.getElementById('stage-canvas');
const statusPill = document.getElementById('status-pill');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const chatOverlay = document.getElementById('chat-overlay');
const captionBar = document.getElementById('caption-bar');

const runtime = new SteveStageRuntime(canvas);
runtime.start();

let hidePillTimer = null;

function setStatus(label, kind = 'pending', autoHide = false) {
  statusText.textContent = label;
  statusDot.className = `dot ${kind}`;
  statusPill.classList.remove('hidden-idle');

  if (hidePillTimer) {
    clearTimeout(hidePillTimer);
    hidePillTimer = null;
  }
  if (autoHide) {
    hidePillTimer = setTimeout(() => {
      statusPill.classList.add('hidden-idle');
    }, 2400);
  }
}

function applyBackground(bg) {
  const valid = ['studio', 'room', 'green', 'blue', 'slate', 'transparent'];
  const next = valid.includes(bg) ? bg : 'studio';
  for (const name of valid) {
    document.body.classList.toggle(`bg-${name}`, name === next);
  }
}

let latestStmTurns = [];
let showChatOverlay = false;

function renderChatOverlay() {
  const visible = Boolean(showChatOverlay && latestStmTurns.length > 0);
  chatOverlay.classList.toggle('visible', visible);
  chatOverlay.innerHTML = '';
  if (!visible) return;

  for (const turn of latestStmTurns.slice(-5)) {
    const bubble = document.createElement('div');
    bubble.className = `stage-msg ${turn.role === 'assistant' ? 'assistant' : 'user'}`;

    const who = document.createElement('div');
    who.className = 'stage-msg-who';
    who.textContent = turn.role === 'assistant' ? `Steve · ${turn.pose || 'neutral'}` : 'Chat';

    const body = document.createElement('div');
    body.textContent = String(turn.content || '');

    bubble.append(who, body);
    chatOverlay.appendChild(bubble);
  }
}

function applyState(state, reason = 'init') {
  if (!state) return;
  if (state.stage) {
    applyBackground(state.stage.background);
    runtime.applyStageSettings(state.stage);
    showChatOverlay = Boolean(state.stage.showChatOverlay);
    renderChatOverlay();
  }
  if (state.activePose && reason !== 'stage_settings') {
    runtime.setPose(state.activePose, reason === 'init');
  }

  const showCaption = Boolean(state.stage?.showCaption && state.lastResponse);
  captionBar.textContent = state.lastResponse || '';
  captionBar.classList.toggle('visible', showCaption);
}

let avatarLoaded = false;

async function boot() {
  try {
    await runtime.loadAvatar('/assets/Steve.vrm');
    avatarLoaded = true;
    setStatus('Steve ready', 'live', true);
  } catch (err) {
    console.error(err);
    setStatus('Failed to load Steve.vrm', 'error', false);
  }
  connectWebSocket();
}

function connectWebSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'hello', role: 'stage' }));
    if (avatarLoaded) {
      setStatus('Live · Stage connected', 'live', true);
    }
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'init') {
      runtime.setCatalog(msg.poses, false);
      latestStmTurns = msg.brain?.stmTurns || [];
      runtime.setStudioLiveMode(msg.brain?.llm?.chatMode);
      applyState(msg.state, 'init');
      if (avatarLoaded) {
        setStatus(`Live · ${msg.state?.activePose || 'neutral'}`, 'live', true);
      }
      return;
    }

    if (msg.type === 'brain_update') {
      latestStmTurns = msg.brain?.stmTurns || [];
      runtime.setStudioLiveMode(msg.brain?.llm?.chatMode);
      renderChatOverlay();
      return;
    }

    if (msg.type === 'state_update') {
      applyState(msg.state, msg.reason);
      if (avatarLoaded) {
        setStatus(`Live · ${msg.state?.activePose || 'neutral'}`, 'live', true);
      }
      return;
    }

    if (msg.type === 'vfx_burst') {
      runtime.triggerBurst(msg.kind || 'fireworks');
    }
  });

  ws.addEventListener('close', () => {
    setStatus('Reconnecting to server…', 'error', false);
    setTimeout(connectWebSocket, 1500);
  });
}

boot();
