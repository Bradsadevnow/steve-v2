// Steve's local voice: Unsloth's audio.cpp engine running VoxCPM2, copying Steve's saved voice sample.
// Steve starts and stops the engine himself; Unsloth Studio does not need to be open.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VOICE_SAMPLE_RATE = 48000;
const PORT = Number(process.env.STEVE_VOICE_PORT) || 8791;
const SEED = 11;
const READY_TIMEOUT_MS = 120_000;
const PHRASE_TIMEOUT_MS = 30_000;

/** Where Unsloth keeps the engine, its CUDA libraries, and the VoxCPM2 weights. Null when anything is missing. */
export function findVoiceEngine({ home = os.homedir(), root = process.cwd() } = {}) {
  const engineDir = path.join(home, '.unsloth', 'audio.cpp');
  const binary = path.join(engineDir, process.platform === 'win32' ? 'audiocpp_server.exe' : 'audiocpp_server');
  const packages = path.join(home, '.unsloth', 'studio', 'unsloth_studio', 'Lib', 'site-packages');
  const snapshots = path.join(home, '.cache', 'huggingface', 'hub', 'models--audio-cpp--audio.cpp-gguf', 'snapshots');
  const sample = path.join(root, 'data', 'voices', 'steve_catgirl_ref.wav');
  const transcript = path.join(root, 'data', 'voices', 'steve_catgirl_ref.txt');
  if (!fs.existsSync(binary) || !fs.existsSync(sample)) return null;
  const modelDir = fs.existsSync(snapshots)
    ? fs.readdirSync(snapshots).map(name => path.join(snapshots, name, 'VoxCPM2-GGUF'))
      .find(dir => fs.existsSync(path.join(dir, 'voxcpm2-q8_0.gguf')))
    : null;
  if (!modelDir) return null;
  const libDirs = [engineDir, path.join(packages, 'nvidia', 'cu13', 'bin'), path.join(packages, 'nvidia', 'cu13', 'bin', 'x86_64'),
    path.join(packages, 'torch', 'lib')].filter(dir => fs.existsSync(dir));
  return {
    binary, engineDir, libDirs, modelDir, sample,
    sampleText: fs.existsSync(transcript) ? fs.readFileSync(transcript, 'utf8').trim() : '',
  };
}

/** Stops an engine a force-killed Steve left behind. Only engines started with Steve's own config are touched. */
function stopLeftoverEngines(config) {
  try {
    if (process.platform === 'win32') {
      execFileSync('powershell.exe', ['-NoProfile', '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='audiocpp_server.exe'" | Where-Object { $_.CommandLine -like '*${config.replaceAll("'", "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`],
      { stdio: 'ignore', timeout: 15_000, windowsHide: true });
    } else {
      execFileSync('pkill', ['-f', config], { stdio: 'ignore' });
    }
  } catch {
    // Nothing to stop.
  }
}

/**
 * Starts the engine, restarts it if it dies, and streams speech for one phrase at a time.
 * `speak` yields raw 16-bit mono PCM at VOICE_SAMPLE_RATE.
 */
export function createVoiceEngine({ found = findVoiceEngine(), port = PORT, fetchFn = fetch, spawnFn = spawn, cleanup = stopLeftoverEngines,
  backend = process.env.STEVE_VOICE_BACKEND === 'vulkan' ? 'vulkan' : 'cuda',
  workDir = path.join(os.tmpdir(), 'steve-voice'), onState } = {}) {
  let child = null;
  let state = found ? 'off' : 'unavailable';
  let lastError = found ? null : 'Steve’s local voice engine, the VoxCPM2 model, or his voice sample is missing.';
  let starting = null;
  let stopping = false;
  let restarts = 0;
  const base = `http://127.0.0.1:${port}`;
  const setState = (next, error = null) => {
    state = next;
    lastError = error;
    onState?.({ state, error });
  };

  async function waitReady() {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (!child) throw new Error(lastError || 'The voice engine stopped while starting.');
      try {
        const models = await (await fetchFn(`${base}/v1/models`, { signal: AbortSignal.timeout(2000) })).json();
        if (models.data?.some(model => model.id === 'steve' && model.loaded)) return;
      } catch {
        // Not listening yet.
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('The voice engine did not get ready in time.');
  }

  function start() {
    if (!found) return Promise.resolve(false);
    if (state === 'ready') return Promise.resolve(true);
    if (starting) return starting;
    stopping = false;
    starting = (async () => {
      setState('starting');
      fs.mkdirSync(workDir, { recursive: true });
      const config = path.join(workDir, 'server.json');
      if (restarts === 0) cleanup(config);
      fs.writeFileSync(config, JSON.stringify({
        host: '127.0.0.1', port, backend, lazy_load: false, max_loaded_models: 1,
        // Phrases queue behind one another instead of being refused while the engine is busy.
        busy_timeout_ms: 20_000,
        models: [{ id: 'steve', family: 'voxcpm2', path: found.modelDir, task: 'tts', mode: 'streaming' }],
      }));
      const env = { ...process.env, PATH: [...found.libDirs, process.env.PATH].join(path.delimiter) };
      const log = fs.openSync(path.join(workDir, 'server.log'), 'w');
      child = spawnFn(found.binary, ['--config', config, '--no-ui', '--threads', '8'],
        { cwd: found.engineDir, env, stdio: ['ignore', log, log], windowsHide: true });
      child.once('exit', code => {
        child = null;
        if (stopping) return setState('off');
        setState('failed', `The voice engine stopped (exit ${code}).`);
        // Bring it back, with a growing pause so a broken install doesn't spin.
        if (restarts < 5) setTimeout(() => { restarts++; void start(); }, 2000 * 2 ** restarts).unref();
      });
      try {
        await waitReady();
        restarts = 0;
        setState('ready');
        return true;
      } catch (error) {
        setState('failed', error.message);
        child?.kill();
        return false;
      }
    })().finally(() => { starting = null; });
    return starting;
  }

  function stop() {
    stopping = true;
    child?.kill();
    child = null;
    setState(found ? 'off' : 'unavailable', lastError);
  }

  async function* speak(text, { style = '', signal } = {}) {
    if (state !== 'ready') throw new Error('The voice engine is not ready.');
    const timeout = AbortSignal.timeout(PHRASE_TIMEOUT_MS);
    const res = await fetchFn(`${base}/v1/audio/speech`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify({
        model: 'steve', input: `${style ? `(${style})` : ''}${text}`, voice_ref: found.sample,
        ...(found.sampleText && { reference_text: found.sampleText }),
        response_format: 'pcm', stream: true, stream_format: 'sse', seed: SEED,
        options: { retry_badcase: false, stream_frames_per_event: 1 },
      }),
    });
    if (!res.ok) throw new Error(`The voice engine refused the phrase (${res.status}).`);
    const decoder = new TextDecoder();
    let buffered = '';
    for await (const part of res.body) {
      buffered += decoder.decode(part, { stream: true });
      let cut;
      while ((cut = buffered.indexOf('\n\n')) >= 0) {
        const frame = buffered.slice(0, cut);
        buffered = buffered.slice(cut + 2);
        const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('');
        if (!data || data === '[DONE]') continue;
        const event = JSON.parse(data);
        if (event.type === 'error') throw new Error(event.error?.message || event.message || 'The voice engine failed mid-phrase.');
        const audio = event.audio ?? event.delta;
        if (typeof audio === 'string' && audio) yield Buffer.from(audio, 'base64');
      }
    }
  }

  return {
    start, stop, speak,
    get state() { return state; },
    get error() { return lastError; },
    get available() { return Boolean(found); },
  };
}
