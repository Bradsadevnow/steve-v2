import { randomUUID } from 'node:crypto';
import { getLlmConfig } from './memory.mjs';

const MODEL = 'audio-cpp/audio.cpp-gguf/Kokoro-82M-GGUF';
const VOICE_NAME = 'af_heart';
const VOICE_SPEED = 1.15;
const MAX_WAV_BYTES = 8 * 1024 * 1024;
const CLIP_LIFETIME_MS = 120000;

export function spokenText(text) {
  return String(text || '')
    .replace(/\[(?:current activity|earlier activity \d+|activity unknown)\]\s*/gi, '')
    .replaceAll('*', '')
    .trim();
}

export async function synthesizeSteve(text, { signal } = {}) {
  const config = getLlmConfig();
  const base = new URL(config.baseUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) {
    throw new Error('Steve’s voice requires a local Unsloth endpoint.');
  }
  const url = config.baseUrl.replace(/\/+$/, '');
  const headers = config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {};
  const requestOptions = timeout => ({
    headers,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
  });

  const options = requestOptions(60000);
  const result = await fetch(`${url}/audio/speech`, {
    ...options,
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      voice: VOICE_NAME,
      input: text,
      speed: VOICE_SPEED,
      response_format: 'wav',
    }),
  });
  if (!result.ok) {
    let message = `Voice request failed (${result.status}).`;
    try {
      const errorText = await result.text();
      if (errorText) {
        const parsed = JSON.parse(errorText);
        message = parsed.error?.message || parsed.detail || message;
      }
    } catch {
      // Keep status message when error body is not JSON.
    }
    throw new Error(message);
  }
  const wav = Buffer.from(await result.arrayBuffer());
  if (wav.length > MAX_WAV_BYTES) {
    throw new Error('Unsloth did not return a usable voice clip.');
  }
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Unsloth returned audio in an unexpected format.');
  }
  return wav;
}

// The most recently enabled stage owns audio playback. Keep only one queued
// reply behind the in-flight synthesis so old turns don't pile up.
export function createStageSpeech({ synthesize = synthesizeSteve } = {}) {
  let owner = null;
  let pending = null;
  let inFlight = null;
  const clips = new Map();

  const send = (socket, payload) => {
    if (socket?.readyState === 1) socket.send(JSON.stringify(payload));
  };
  const clear = () => {
    pending = null;
    inFlight?.abort();
    clips.clear();
    send(owner, { type: 'stage_voice_clear' });
  };
  const setEnabled = (socket, enabled) => {
    if (enabled && socket !== owner) {
      clear();
      send(owner, { type: 'stage_voice_state', enabled: false });
      owner = socket;
    } else if (!enabled && socket === owner) {
      clear();
      owner = null;
    }
    send(socket, { type: 'stage_voice_state', enabled: socket === owner });
  };

  async function playNext() {
    if (inFlight || !pending) return;
    const { socket, text } = pending;
    pending = null;
    const controller = new AbortController();
    inFlight = controller;
    try {
      const wav = await synthesize(text, { signal: controller.signal });
      if (socket !== owner || controller.signal.aborted || socket.readyState !== 1) return;
      const id = randomUUID();
      clips.set(id, { wav, expires: Date.now() + CLIP_LIFETIME_MS });
      while (clips.size > 4) clips.delete(clips.keys().next().value);
      send(socket, { type: 'stage_voice_audio', url: `/api/stage-voice/${id}.wav` });
    } catch (err) {
      if (socket === owner && !controller.signal.aborted) {
        send(socket, { type: 'stage_voice_error', error: err.message || 'Could not generate speech.' });
      }
    } finally {
      inFlight = null;
      void playNext();
    }
  }

  return {
    setEnabled,
    clear,
    disconnect(socket) {
      if (socket === owner) setEnabled(socket, false);
    },
    say(text) {
      text = spokenText(text);
      if (!text || owner?.readyState !== 1) return;
      pending = { socket: owner, text };
      void playNext();
    },
    getClip(id) {
      const clip = clips.get(id);
      if (!clip || clip.expires < Date.now()) {
        clips.delete(id);
        return null;
      }
      return clip.wav;
    },
  };
}
