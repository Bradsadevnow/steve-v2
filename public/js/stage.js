import { SteveStageRuntime } from '/js/vrm-runtime.js';

const canvas = document.getElementById('stage-canvas');
const statusPill = document.getElementById('status-pill');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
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
  const valid = ['studio', 'green', 'blue', 'slate', 'transparent'];
  const next = valid.includes(bg) ? bg : 'studio';
  for (const name of valid) {
    document.body.classList.toggle(`bg-${name}`, name === next);
  }
}

function applyState(state, reason = 'init') {
  if (!state) return;
  if (state.stage) {
    applyBackground(state.stage.background);
    runtime.applyStageSettings(state.stage);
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
      applyState(msg.state, 'init');
      if (avatarLoaded) {
        setStatus(`Live · ${msg.state?.activePose || 'neutral'}`, 'live', true);
      }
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
