const connDot = document.getElementById('conn-dot');
const connText = document.getElementById('conn-text');
const stageCount = document.getElementById('stage-count');
const activePoseLabel = document.getElementById('active-pose-label');
const stickyPoseLabel = document.getElementById('sticky-pose-label');
const poseGrid = document.getElementById('pose-grid');
const burstBtn = document.getElementById('burst-btn');
const resetBtn = document.getElementById('reset-btn');
const aiJsonInput = document.getElementById('ai-json');
const aiError = document.getElementById('ai-error');
const sendAiBtn = document.getElementById('send-ai-btn');
const historyList = document.getElementById('history-list');

const toggleBlink = document.getElementById('toggle-blink');
const toggleIdle = document.getElementById('toggle-idle');
const toggleVfx = document.getElementById('toggle-vfx');
const toggleCaption = document.getElementById('toggle-caption');

let ws = null;
let poses = {};
let poseOrder = [];
let currentState = null;

function sendWs(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function triggerPose(poseId) {
  sendWs({ type: 'set_pose', pose: poseId, source: 'human' });
}

function renderPoses() {
  poseGrid.innerHTML = '';
  poseOrder = Object.keys(poses);

  poseOrder.forEach((id, index) => {
    const def = poses[id];
    const btn = document.createElement('button');
    btn.className = 'pose-btn';
    btn.dataset.poseId = id;

    const shortcut = index < 9 ? String(index + 1) : '';
    const lifecycleTag =
      def.lifecycle === 'impulse'
        ? `<span class="tag impulse">impulse · ${((def.durationMs || 2400) / 1000).toFixed(1)}s</span>`
        : `<span class="tag">sticky</span>`;
    const vrmaTag = def.vrmaAvailable ? `<span class="tag vrma">vrma</span>` : '';

    btn.innerHTML = `
      <div class="pose-top">
        <span class="pose-name">${def.label || id}</span>
        ${shortcut ? `<span class="pose-key">${shortcut}</span>` : ''}
      </div>
      <div class="pose-desc">${def.description || ''}</div>
      <div class="pose-meta">
        ${lifecycleTag}
        ${vrmaTag}
      </div>
    `;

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

function renderState(state, clients) {
  currentState = state;
  if (clients) {
    stageCount.textContent = String(clients.stages ?? 0);
  }
  if (!state) return;

  activePoseLabel.textContent = state.activePose;
  stickyPoseLabel.textContent = state.stickyPose;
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
  }

  renderHistory(state.history || []);
}

function renderHistory(items) {
  historyList.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'history-item';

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

    row.append(left, right);
    historyList.appendChild(row);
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
      return;
    }

    if (msg.type === 'state_update' || msg.type === 'presence') {
      renderState(msg.state, msg.clients);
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
  if (event.target && ['TEXTAREA', 'INPUT'].includes(event.target.tagName)) {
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
