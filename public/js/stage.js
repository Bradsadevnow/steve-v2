import { SteveStageRuntime } from '/js/vrm-runtime.js';
import { StageVoice } from '/js/stage-voice.js';
import { StageMoodDemo } from '/js/stage-mood-demo.js';
import { sparkleLevel } from '/js/sparkle.js';
import { DreamWindow } from '/js/dream-window.js';
import { StageSpeechBubble } from '/js/stage-speech.js';
import { StageWhimsyPlayer } from '/js/stage-whimsy.js';
import { StageBedtime } from '/js/stage-bedtime.js';

const canvas = document.getElementById('stage-canvas');
const statusPill = document.getElementById('status-pill');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const chatOverlay = document.getElementById('chat-overlay');
const captionBar = document.getElementById('caption-bar');
const steveSpeech = document.getElementById('steve-speech');
const movementOverlay = document.getElementById('stage-movement');
const cardOverlay = document.getElementById('stage-card-overlay');
const voiceButton = document.getElementById('stage-voice-button');
const stageAudio = document.getElementById('stage-voice-audio');

let voiceSocket = null;
// Inside the cockpit's Chat (`/stage?embed`), the stage drops its own overlays: the chat already shows his words.
const embedded = new URLSearchParams(location.search).has('embed');
if (embedded) document.body.classList.add('stage-embedded');
let movementPerformance = null;
let hideMovementTimer = null;
const runtime = new SteveStageRuntime(canvas, cue => {
  // A gesture starting on the stage twinkles where it happens.
  if (cue.status === 'playing' && cue.id === runtime.timeline.id) {
    const playing = runtime.timeline.cues.find(item => item.index === cue.index);
    if (playing) runtime.vfx.cueTwinkle(playing.regions ?? [playing.lane]);
  }
  if (movementPerformance?.id === cue.id) {
    const move = movementPerformance.cues.get(cue.index);
    if (move) {
      move.playing = cue.status === 'playing';
      renderStageMovement(cue.status === 'played');
    }
  }
  if (voiceSocket?.readyState === WebSocket.OPEN) {
    voiceSocket.send(JSON.stringify({ type: 'performance_status', ...cue }));
  }
});
const voice = new StageVoice(voiceButton, stageAudio, setStatus, (enabled, mode) => {
  if (voiceSocket?.readyState === WebSocket.OPEN) {
    voiceSocket.send(JSON.stringify({ type: 'stage_voice', enabled, mode }));
  }
}, report => {
  if (voiceSocket?.readyState === WebSocket.OPEN) voiceSocket.send(JSON.stringify(report));
});
runtime.readVoiceMouth = () => voice.mouthShapes();
// The stage follows the cockpit's Sparkle setting, including changes made while it's open.
function applyStageSparkle() {
  const level = sparkleLevel();
  document.documentElement.dataset.sparkle = level;
  runtime.vfx.setSparkleLevel(level);
}
applyStageSparkle();
addEventListener('storage', event => {
  if (event.key === 'steve.sparkle') applyStageSparkle();
});

// How Steve is delivering the current reply. While his voice is audible the speaking motion follows the
// audio; with the voice muted it falls back to the server's estimate of how long the reply takes to say.
let delivery = null;
let listeningTurn = null;
function clearListening() {
  listeningTurn = null;
  runtime.listening = false;
}
// The sentences of the current voiced reply Steve has reached, so gestures can land on them as he says them.
let heardTurn = null;
const heardSentences = new Map();
let voiceFinishedTurn = null;   // every phrase of this turn has been generated
let clipFallbackTurn = null;    // this turn's voice fell back to one whole clip
voice.onSentence = (turnId, sentence) => {
  if (turnId === listeningTurn) clearListening();
  if (heardTurn !== turnId) {
    heardTurn = turnId;
    heardSentences.clear();
  }
  const now = performance.now();
  heardSentences.set(sentence, now);
  runtime.timeline.hear(turnId, sentence, now);
  dreamFrame.hear(turnId, sentence);
};
let lastSwirlAt = -Infinity;
let seenBootId = null;
// Dream shows turn the stage into a window into his imagination: the dream fills the stage behind him and
// the characters and things he names materialize beside him.
const dreamFrame = new DreamWindow(document, {
  sparkle: sparkleLevel,
  onActive: on => {
    document.body.classList.toggle('dream-window-on', on);
    runtime.setDreamBackdrop(on);
  },
});
// On the chat's stage his words live in this bubble, not the chat (Brad, 2026-12-10). The chat holds his newest
// reply back until the bubble is done with it, then files it into the history.
const speechBubble = new StageSpeechBubble(steveSpeech, {
  onHidden: key => {
    if (embedded && window.parent !== window) window.parent.postMessage({ type: 'steve-speech-done', key }, location.origin);
  },
});
const whimsy = new StageWhimsyPlayer({
  badgeEl: document.getElementById('whimsy-badge'),
  // The same Stop the cockpit's Tools panel uses, so every stage and the cockpit agree the music is off.
  onStop: () => fetch('/api/tools/whimsy', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'stop' }) }).catch(() => {}),
});
// Bedtime: when Steve is tucked in from the cockpit, the stage goes to night and he sleeps until the run is done.
const bedtime = new StageBedtime(document, { runtime, whimsy, isReady: () => avatarLoaded });
voiceButton.addEventListener('click', () => { void whimsy.unlock(); });
document.addEventListener('pointerdown', () => { void whimsy.unlock(); }, { once: true });
document.addEventListener('keydown', () => { void whimsy.unlock(); }, { once: true });
voice.onSound = sounding => {
  speechBubble.setSpeaking(sounding);
  whimsy.setVoiceDucking(sounding);
  if (sounding && voice.stream?.turnId === listeningTurn) clearListening();
  else runtime.listening = listeningTurn !== null && !sounding;
  // A swirl of glitter as he starts talking, not again after every pause between phrases.
  if (sounding && avatarLoaded && performance.now() - lastSwirlAt > 8000) {
    lastSwirlAt = performance.now();
    runtime.vfx.speechSwirl();
  }
  if (sounding && clipFallbackTurn && runtime.timeline.turnId === clipFallbackTurn && runtime.timeline.anchor === 'voice') {
    runtime.timeline.estimate(runtime.timeline.sentenceStartsMs, performance.now());
  }
  if (!sounding && voiceFinishedTurn) runtime.timeline.abandon(voiceFinishedTurn);
  if (!avatarLoaded || moodDemo.active) return;
  const now = performance.now();
  if (sounding) runtime.speaking.sustain(delivery ?? {}, now);
  else runtime.speaking.stop(now);
};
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
  document.body.classList.remove('stage-loading');
}

let latestStmTurns = [];
let liveStageState = null;
const moodDemo = new StageMoodDemo(document, {
  applyMood: mood => {
    runtime.setAffect(mood);
    whimsy.setAffect(mood);
  },
  enterPreview: () => {
    clearListening();
    runtime.speaking.stop(performance.now());
    runtime.applyStageSettings({ idleMotion: true });
    runtime.setPose('neutral', true);
  },
  exitPreview: () => {
    voice.stopPreview();
    runtime.speaking.stop(performance.now());
    applyState(liveStageState, 'demo_return');
  },
});

const clipInput = document.getElementById('stage-audio-file');
const clipButton = document.getElementById('stage-audio-preview');
const clipStatus = document.getElementById('stage-audio-status');
clipInput.addEventListener('change', () => {
  voice.stopPreview();
  clipButton.disabled = !clipInput.files.length;
  clipStatus.textContent = '';
});
clipButton.addEventListener('click', async () => {
  if (voice.previewUrl) {
    voice.stopPreview();
    return;
  }
  if (!clipInput.files.length) return;
  clipButton.disabled = true;
  clipStatus.textContent = '';
  try {
    await voice.playPreview(clipInput.files[0]);
  } catch (error) {
    clipStatus.textContent = error.message || 'Could not play that audio clip.';
  } finally {
    clipButton.disabled = !clipInput.files.length;
  }
});
stageAudio.addEventListener('playing', () => {
  if (!voice.previewUrl || !moodDemo.active) return;
  const durationMs = (stageAudio.duration - stageAudio.currentTime) * 1000;
  runtime.speaking.start({ durationMs }, performance.now());
  clipButton.textContent = 'Stop preview';
});
for (const event of ['pause', 'ended', 'error']) {
  stageAudio.addEventListener(event, () => {
    if (!moodDemo.active) return;
    runtime.speaking.stop(performance.now());
    clipButton.textContent = 'Play preview';
  });
}

// On the chat's stage the cockpit hands over each message as it's sent, so it shows before his reply is saved.
let sentFromChat = '';
if (embedded) {
  window.addEventListener('message', event => {
    if (event.origin !== location.origin) return;
    if (event.data?.type === 'steve-chat-sent') {
      sentFromChat = String(event.data.text || '');
      renderStageDialogue();
    } else if (event.data?.type === 'steve-history') {
      document.body.classList.toggle('cockpit-history', event.data.on === true);
    }
  });
}

function renderStageDialogue() {
  const { stage = {}, lastResponse = '' } = liveStageState || {};
  const dialogue = stage.showChatOverlay || embedded ? latestStmTurns.filter(turn => turn.role !== 'system') : [];
  const lastAssistant = dialogue.findLast(turn => turn.role === 'assistant' && turn.content?.trim());
  const reply = lastAssistant?.content || '';
  if (lastAssistant) {
    speechBubble.show(reply, { key: `${lastAssistant.id ?? ''}:${reply}` });
  } else {
    speechBubble.clear();
  }

  const caption = stage.showCaption && lastResponse !== reply ? lastResponse : '';
  captionBar.textContent = caption;
  captionBar.classList.toggle('visible', Boolean(caption));

  const hostTurns = dialogue.slice(-5).filter(turn => turn.role === 'user');
  if (sentFromChat) {
    if (hostTurns.at(-1)?.content?.trim() === sentFromChat.trim()) sentFromChat = '';
    else hostTurns.push({ role: 'user', content: sentFromChat });
    while (hostTurns.length > 3 && sentFromChat) hostTurns.shift();
  }
  chatOverlay.classList.toggle('visible', hostTurns.length > 0);
  chatOverlay.innerHTML = '';
  for (const turn of hostTurns) {
    const bubble = document.createElement('div');
    bubble.className = 'stage-msg';

    const who = document.createElement('div');
    who.className = 'stage-msg-who';
    who.textContent = 'Chat';

    const body = document.createElement('div');
    body.textContent = String(turn.content || '');

    bubble.append(who, body);
    chatOverlay.appendChild(bubble);
  }
}

function renderStageMovement(holdLast = false) {
  clearTimeout(hideMovementTimer);
  const enabled = liveStageState?.stage?.showChatOverlay;
  const moves = enabled && movementPerformance
    ? [...movementPerformance.cues.values()].filter(move => move.playing).map(move => move.label)
    : [];
  if (enabled && holdLast && !moves.length && !movementOverlay.hidden) {
    hideMovementTimer = setTimeout(renderStageMovement, 2400);
    return;
  }
  movementOverlay.textContent = moves.join(' · ');
  movementOverlay.hidden = !moves.length;
}

function applyState(state, reason = 'init') {
  if (!state) return;
  const overlayChanged = liveStageState?.stage?.showChatOverlay !== state.stage?.showChatOverlay;
  liveStageState = state;
  if (state.stage) {
    applyBackground(state.stage.background);
    runtime.applyStageSettings(moodDemo.active ? { ...state.stage, idleMotion: true } : state.stage);
  }
  if (state.activePose && reason !== 'stage_settings' && !moodDemo.active) {
    if ((reason === 'pose_changed' || reason === 'pose_interrupted') && state.source !== 'lifecycle-return') {
      runtime.speaking.stop(performance.now());
    }
    runtime.setPose(state.activePose, reason === 'init' || reason === 'demo_return');
  }

  renderStageDialogue();
  if (overlayChanged) renderStageMovement();
  renderStageChat(Boolean(state.stage?.showChatBox));
  document.body.classList.toggle('music-title-off', state.stage?.showMusicTitle === false);
}

// The chat box on stage: a message sent here is an ordinary chat turn, so the cockpit's Chat tab shows it too.
const stageChat = document.getElementById('stage-chat');
const stageChatInput = document.getElementById('stage-chat-input');
const stageChatSend = document.getElementById('stage-chat-send');
const stageChatStatus = document.getElementById('stage-chat-status');

/** The stage chat box naps with him: it says so instead of taking messages while he's due for bed or asleep. */
function renderStageChatSleep(state) {
  const sleepy = Boolean(state?.due || state?.running);
  stageChatInput.disabled = stageChatSend.disabled = sleepy;
  stageChatInput.placeholder = state?.running ? 'Shhh… Steve is sleeping 💤' : sleepy ? 'Steve is sleepy… tuck him in from the cockpit 💤' : 'Say something to Steve…';
}

function renderStageChat(enabled) {
  if (stageChat.hidden !== !enabled) stageChat.hidden = !enabled;
  document.body.classList.toggle('stage-chat-on', enabled);
}

stageChat.addEventListener('submit', async event => {
  event.preventDefault();
  const message = stageChatInput.value.trim();
  if (!message || stageChat.dataset.busy === 'true') return;
  stageChat.dataset.busy = 'true';
  stageChatSend.disabled = true;
  stageChatStatus.textContent = '';
  try {
    const response = await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || 'Steve couldn’t reply.');
    if (stageChatInput.value.trim() === message) stageChatInput.value = '';
  } catch (error) {
    stageChatStatus.textContent = error.message;
  } finally {
    stageChat.dataset.busy = 'false';
    stageChatSend.disabled = stageChatInput.disabled;
    stageChatInput.focus({ preventScroll: true });
  }
});
// Typing here never reaches the stage's own keyboard shortcuts (mood demo, poses).
stageChatInput.addEventListener('keydown', event => event.stopPropagation());

let avatarLoaded = false;

async function boot() {
  try {
    await runtime.loadAvatar('/assets/Steve.vrm');
    avatarLoaded = true;
    if (bedtime.asleep) runtime.setSleeping(true);
    setStatus('Steve ready', 'live', true);
  } catch (err) {
    console.error(err);
    setStatus('Failed to load Steve.vrm', 'error', false);
  }
  connectWebSocket();
}

// The server asks a visible stage to report what it played: a hidden tab draws no frames, so it can't.
document.addEventListener('visibilitychange', () => {
  if (voiceSocket?.readyState === WebSocket.OPEN) {
    voiceSocket.send(JSON.stringify({ type: 'stage_visibility', visible: !resting && document.visibilityState === 'visible' }));
  }
});

// While the cockpit shows the stage, this one rests: no frames, like a hidden tab, so there's one render at a time.
let resting = false;
function setResting(next) {
  resting = next;
  runtime.resting = next;
  whimsy.setResting(next);
  voice.resting = next;
  document.body.classList.toggle('stage-resting', next);
  if (voiceSocket?.readyState === WebSocket.OPEN) {
    voiceSocket.send(JSON.stringify({ type: 'stage_visibility', visible: !next && document.visibilityState === 'visible' }));
  }
}

// A hidden or resting tab draws no frames, so keep the cue clock running and reporting while it's in the background.
setInterval(() => {
  if (document.visibilityState !== 'hidden' && !resting) return;
  runtime.timeline.sample(performance.now());
  runtime.timeline.afterRender();
}, 250);

function connectWebSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  voiceSocket = ws;

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'hello', role: 'stage', performanceReady: avatarLoaded, voiceStream: true, embedded,
      visible: document.visibilityState === 'visible' }));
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

    if (msg.type === 'stage_rest') {
      setResting(msg.resting === true);
      return;
    }
    if (msg.type === 'dream_show_start') {
      dreamFrame.start(msg);
      whimsy.startDream({ title: msg.title, reaction: msg.scenes?.[0]?.reaction });
      return;
    }
    if (msg.type === 'dream_scene') {
      dreamFrame.scene(msg, { waitForVoice: voice.enabled });
      if (avatarLoaded) {
        // Every new picture arrives with a swirl of glitter and twinkles where he moves.
        lastSwirlAt = performance.now();
        runtime.vfx.speechSwirl();
        runtime.vfx.cueTwinkle(['head', 'arms', 'torso']);
      }
      return;
    }
    if (msg.type === 'dream_show_end') {
      dreamFrame.end();
      whimsy.endDream();
      return;
    }
    if (msg.type === 'whimsy_state') {
      whimsy.applyState(msg.whimsy);
      return;
    }
    if (msg.type === 'stage_mood_demo_toggle') {
      if (avatarLoaded) moodDemo.togglePreview();
      return;
    }
    if ((msg.type === 'init' || msg.type === 'brain_update') && msg.brain?.bedtime) {
      bedtime.apply(msg.brain.bedtime);
      renderStageChatSleep(msg.brain.bedtime);
    }
    if ((msg.type === 'init' || msg.type === 'brain_update') && msg.brain?.affect?.mood) runtime.vfx.setMood(msg.brain.affect.mood);
    if ((msg.type === 'init' || msg.type === 'brain_update') && !moodDemo.active && msg.brain?.affect) {
      whimsy.setAffect(msg.brain.affect);
    }
    if (msg.type === 'init') {
      // A restarted server may serve new stage code: reload so the stage doesn't keep playing the old page.
      if (msg.bootId && seenBootId && msg.bootId !== seenBootId) {
        location.reload();
        return;
      }
      seenBootId = msg.bootId || seenBootId;
      runtime.setCatalog(msg.poses, false);
      if (avatarLoaded) moodDemo.setLiveMood(msg.brain?.affect);
      latestStmTurns = msg.brain?.stmTurns || [];
      if (msg.stageSet?.url) {
        void runtime.loadStageSet(msg.stageSet.url).catch(err => console.warn('Set load:', err));
      }
      applyState(msg.state, 'init');
      if (Array.isArray(msg.stageProps)) {
        for (const prop of msg.stageProps) {
          void runtime.loadStageProp(prop.propId, prop.url, prop).catch(err => console.warn('Prop load:', err));
        }
      }
      if (avatarLoaded) {
        setStatus(`Live · ${msg.state?.activePose || 'neutral'}`, 'live', true);
      }
      return;
    }

    if (msg.type === 'brain_update') {
      if (avatarLoaded) moodDemo.setLiveMood(msg.brain?.affect);
      latestStmTurns = msg.brain?.stmTurns || [];
      renderStageDialogue();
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
    if (msg.type === 'stage_listening') {
      if (!msg.active) {
        if (msg.turnId === listeningTurn) clearListening();
      } else if (!moodDemo.active && heardTurn !== msg.turnId) {
        listeningTurn = msg.turnId;
        runtime.listening = !voice.sounding;
        if (!voice.sounding) runtime.speaking.stop(performance.now());
      }
      return;
    }
    if (msg.type === 'stage_delivery' && avatarLoaded && !moodDemo.active) {
      delivery = { reaction: msg.reaction, intensity: msg.intensity };
      if (voice.sounding) runtime.speaking.sustain(delivery, performance.now());
      else runtime.speaking.start(msg, performance.now());
      return;
    }
    if (msg.type === 'stage_delivery_stop') {
      delivery = null;
      runtime.speaking.stop(performance.now());
      return;
    }
    if (msg.type === 'performance_play' && avatarLoaded) {
      movementPerformance = {
        id: msg.id,
        cues: new Map(msg.cues.map(cue => [cue.index, { label: cue.label || cue.id, playing: false }])),
      };
      renderStageMovement();
      // A stage with the voice off can't hear sentences, so it times them by estimate.
      const anchored = msg.anchor === 'voice' && !voice.enabled ? { ...msg, anchor: 'estimate' } : msg;
      runtime.playPerformance(anchored, performance.now(), msg.turnId && msg.turnId === heardTurn ? heardSentences : undefined);
      if (msg.turnId && msg.turnId === voiceFinishedTurn && !voice.sounding) runtime.timeline.abandon(msg.turnId);
      return;
    }
    if (msg.type === 'performance_stop') {
      runtime.stopPerformance(msg.id);
      if (movementPerformance?.id === msg.id) {
        movementPerformance = null;
        renderStageMovement();
      }
      return;
    }
    if (msg.type === 'cast_avatar' && avatarLoaded) {
      if (msg.url) {
        void runtime.loadActor(msg.actorId, msg.url, { position: msg.position || null, style: msg.style || null })
          .catch(err => setStatus(err.message, 'error', false));
      } else {
        runtime.unloadActor(msg.actorId);
      }
      return;
    }
    if (msg.type === 'cast_style' && avatarLoaded) {
      runtime.styleActor(msg.actorId, msg.style || {});
      return;
    }
    if (msg.type === 'guest_avatar' && avatarLoaded) {
      if (msg.url) {
        void runtime.loadGuest(msg.url, msg.style || null).catch(err => setStatus(err.message, 'error', false));
      } else {
        runtime.unloadGuest();
      }
      return;
    }
    if (msg.type === 'guest_style' && avatarLoaded) {
      runtime.styleGuest(msg.style || {});
      return;
    }
    if (msg.type === 'guest_performance' && avatarLoaded) {
      runtime.guest?.timeline.play(msg, performance.now());
      return;
    }
    if (msg.type === 'stage_set' && msg.stageSet?.url) {
      void runtime.loadStageSet(msg.stageSet.url)
        .catch(err => setStatus(`Set load failed: ${err.message}`, 'error', false));
      return;
    }
    if (msg.type === 'stage_prop') {
      if (msg.action === 'clear') {
        runtime.clearStageProps();
      } else if (msg.action === 'remove' && msg.propId) {
        runtime.unloadStageProp(msg.propId);
      } else if (msg.prop?.propId && msg.prop?.url) {
        void runtime.loadStageProp(msg.prop.propId, msg.prop.url, msg.prop)
          .catch(err => setStatus(`Prop load failed: ${err.message}`, 'error', false));
      }
      return;
    }
    if (msg.type === 'stage_card') {
      if (!cardOverlay) return;
      if (!msg.card?.prompt) {
        cardOverlay.hidden = true;
        cardOverlay.innerHTML = '';
        return;
      }
      cardOverlay.innerHTML = '';
      const black = document.createElement('div');
      black.className = 'stage-card-black';
      black.textContent = msg.card.prompt;
      cardOverlay.append(black);
      if (msg.card.played) {
        const white = document.createElement('div');
        white.className = 'stage-card-white';
        white.textContent = msg.card.played;
        cardOverlay.append(white);
      }
      cardOverlay.hidden = false;
      return;
    }
    if (msg.type === 'stage_voice_audio') {
      runtime.activeVoiceActor = msg.actor || 'steve';
      voice.enqueue(msg.url);
      return;
    }
    if (msg.type === 'voice_chunk') {
      runtime.activeVoiceActor = msg.actor || 'steve';
      voice.streamChunk(msg);
      return;
    }
    if (msg.type === 'voice_phrase_end') {
      voice.streamPhraseEnd(msg);
      return;
    }
    if (msg.type === 'voice_stop') {
      voice.stopStream(msg.turnId);
      runtime.timeline.abandon(msg.turnId);
      return;
    }
    if (msg.type === 'voice_end') {
      if (msg.reason === 'fallback') clipFallbackTurn = msg.turnId;
      else {
        voiceFinishedTurn = msg.turnId;
        if (!voice.sounding) runtime.timeline.abandon(msg.turnId);
      }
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
    clearListening();
    dreamFrame.end();
    runtime.timeline.stop();
    movementPerformance = null;
    renderStageMovement();
    runtime.speaking.stop(performance.now());
    voice.setConnected(false);
    setStatus('Reconnecting to server…', 'error', false);
    setTimeout(connectWebSocket, 1500);
  });
}

boot();
