import { SteveStageRuntime } from '/js/vrm-runtime.js';
import { StageVoice } from '/js/stage-voice.js';
import { StageMoodDemo } from '/js/stage-mood-demo.js';

const canvas = document.getElementById('stage-canvas');
const statusPill = document.getElementById('status-pill');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const chatOverlay = document.getElementById('chat-overlay');
const captionBar = document.getElementById('caption-bar');
const voiceButton = document.getElementById('stage-voice-button');

let voiceSocket = null;
const runtime = new SteveStageRuntime(canvas, cue => {
  if (voiceSocket?.readyState === WebSocket.OPEN) {
    voiceSocket.send(JSON.stringify({ type: 'performance_status', ...cue }));
  }
});
const voice = new StageVoice(voiceButton, document.getElementById('stage-voice-audio'), setStatus, enabled => {
  if (voiceSocket?.readyState === WebSocket.OPEN) {
    voiceSocket.send(JSON.stringify({ type: 'stage_voice', enabled }));
  }
});
runtime.readVoiceLevel = () => voice.mouthLevel();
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
let liveStageState = null;
const moodDemo = new StageMoodDemo(document, {
  applyMood: mood => runtime.setAffect(mood),
  enterPreview: () => {
    runtime.applyStageSettings({ idleMotion: true });
    runtime.setPose('neutral', true);
  },
  exitPreview: () => applyState(liveStageState, 'demo_return'),
});

function renderChatOverlay() {
  const dialogueTurns = latestStmTurns.filter(t => t.role !== 'system');
  const visible = Boolean(showChatOverlay && dialogueTurns.length > 0);
  chatOverlay.classList.toggle('visible', visible);
  chatOverlay.innerHTML = '';
  if (!visible) return;

  for (const turn of dialogueTurns.slice(-5)) {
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
  liveStageState = state;
  if (state.stage) {
    applyBackground(state.stage.background);
    runtime.applyStageSettings(moodDemo.active ? { ...state.stage, idleMotion: true } : state.stage);
    showChatOverlay = Boolean(state.stage.showChatOverlay);
    renderChatOverlay();
  }
  if (state.activePose && reason !== 'stage_settings' && !moodDemo.active) {
    runtime.setPose(state.activePose, reason === 'init' || reason === 'demo_return', { hasResponse: Boolean(state.lastResponse) });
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
  voiceSocket = ws;

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'hello', role: 'stage', performanceReady: avatarLoaded }));
    voice.setConnected(true);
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
      if (avatarLoaded) moodDemo.setLiveMood(msg.brain?.affect);
      latestStmTurns = msg.brain?.stmTurns || [];
      applyState(msg.state, 'init');
      if (avatarLoaded) {
        setStatus(`Live · ${msg.state?.activePose || 'neutral'}`, 'live', true);
      }
      return;
    }

    if (msg.type === 'brain_update') {
      if (avatarLoaded) moodDemo.setLiveMood(msg.brain?.affect);
      latestStmTurns = msg.brain?.stmTurns || [];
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

    if (msg.type === 'stage_voice_state') {
      voice.setState(msg);
      return;
    }
    if (msg.type === 'performance_play' && avatarLoaded) {
      runtime.timeline.play(msg, performance.now());
      return;
    }
    if (msg.type === 'performance_stop') {
      runtime.timeline.stop(msg.id);
      return;
    }
    if (msg.type === 'stage_voice_audio') {
      voice.enqueue(msg.url);
      return;
    }
    if (msg.type === 'stage_voice_clear') {
      voice.clear();
      return;
    }
    if (msg.type === 'stage_voice_error') {
      setStatus(msg.error || 'Could not generate Steve’s voice.', 'error', false);
      return;
    }
    if (msg.type === 'vfx_burst') {
      runtime.triggerBurst(msg.kind || 'fireworks');
    }
  });

  ws.addEventListener('close', () => {
    runtime.timeline.stop();
    voice.setConnected(false);
    setStatus('Reconnecting to server…', 'error', false);
    setTimeout(connectWebSocket, 1500);
  });
}

boot();
