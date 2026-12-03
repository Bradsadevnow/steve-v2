import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { POSES, getModelFacingCatalog, isValidPoseId } from './poses.mjs';
import {
  admitFact,
  getActiveStmTurns,
  getContextPressure,
  getIdentityContext,
  getPublicLlmConfig,
  getRecentDreams,
  getRecentReceipts,
  initMemoryStore,
  listActiveFacts,
  listProposals,
  reviewProposal,
  saveLlmConfig,
  supersedeFactById,
} from './memory.mjs';
import { getAffectMoodLabel, getAffectState, initAffect } from './affect.mjs';
import { fetchUnslothModels } from './llm.mjs';
import { isSleepRunning, runSleepCycle } from './sleep.mjs';
import { runGovernedTurn } from './turn.mjs';

initMemoryStore();
initAffect();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const VENDOR_DIR = path.join(ROOT_DIR, 'node_modules');

function getRuntimePoses() {
  const out = {};
  for (const [id, def] of Object.entries(POSES)) {
    const rel = def.vrma ? def.vrma.replace(/^\/+/, '') : '';
    const vrmaAvailable = rel ? fsSync.existsSync(path.join(PUBLIC_DIR, rel)) : false;
    out[id] = { ...def, vrmaAvailable };
  }
  return out;
}

const PORT = Number(process.env.PORT || 3737);
const HOST = process.env.HOST || '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.vrm': 'model/gltf-binary',
  '.vrma': 'model/gltf-binary',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const state = {
  activePose: 'neutral',
  stickyPose: 'neutral',
  lastResponse: '',
  source: 'system',
  updatedAt: new Date().toISOString(),
  revertAt: null,
  stage: {
    background: 'room',
    cameraPreset: 'bust',
    showCaption: false,
    showChatOverlay: false,
    autoBlink: true,
    idleMotion: true,
    effectsEnabled: true,
  },
  history: [],
};

let impulseTimer = null;
const clients = new Set();

function recordHistory(entry) {
  state.history.unshift({
    ...entry,
    timestamp: new Date().toISOString(),
  });
  if (state.history.length > 25) {
    state.history.length = 25;
  }
}

function getClientCounts() {
  let stages = 0;
  let controls = 0;
  let agents = 0;
  for (const client of clients) {
    if (client.readyState !== 1) continue;
    if (client.role === 'stage') stages += 1;
    else if (client.role === 'controls') controls += 1;
    else if (client.role === 'agent') agents += 1;
  }
  return { stages, controls, agents };
}

function broadcast(payload) {
  const message = JSON.stringify({
    ...payload,
    clients: getClientCounts(),
  });
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(message);
    }
  }
}

function clearImpulseTimer() {
  if (impulseTimer) {
    clearTimeout(impulseTimer);
    impulseTimer = null;
  }
}

function applyPose(poseId, { response = '', source = 'human' } = {}) {
  if (!isValidPoseId(poseId)) {
    return { ok: false, error: `Unknown pose "${poseId}".` };
  }

  const poseDef = POSES[poseId];
  const previousPose = state.activePose;
  const interrupted = impulseTimer !== null;

  clearImpulseTimer();

  state.activePose = poseId;
  state.source = source;
  state.lastResponse = typeof response === 'string' ? response : '';
  state.updatedAt = new Date().toISOString();

  if (poseDef.lifecycle === 'sticky') {
    state.stickyPose = poseId;
    state.revertAt = null;
  } else {
    const durationMs = poseDef.durationMs ?? 2400;
    const returnPose = state.stickyPose || 'neutral';
    state.revertAt = Date.now() + durationMs;
    impulseTimer = setTimeout(() => {
      impulseTimer = null;
      applyPose(returnPose, { source: 'lifecycle-return' });
    }, durationMs);
  }

  recordHistory({
    from: previousPose,
    to: poseId,
    source,
    interrupted,
    response: state.lastResponse || undefined,
  });

  broadcast({
    type: 'state_update',
    reason: interrupted ? 'pose_interrupted' : 'pose_changed',
    state,
  });

  return { ok: true, state };
}

function updateStageSettings(patch = {}) {
  const allowedBackgrounds = new Set(['studio', 'room', 'green', 'blue', 'slate', 'transparent']);
  const allowedCameras = new Set(['bust', 'waist', 'full']);

  if (typeof patch.background === 'string' && allowedBackgrounds.has(patch.background)) {
    state.stage.background = patch.background;
  }
  if (typeof patch.cameraPreset === 'string' && allowedCameras.has(patch.cameraPreset)) {
    state.stage.cameraPreset = patch.cameraPreset;
  }
  if (typeof patch.showCaption === 'boolean') {
    state.stage.showCaption = patch.showCaption;
  }
  if (typeof patch.showChatOverlay === 'boolean') {
    state.stage.showChatOverlay = patch.showChatOverlay;
  }
  if (typeof patch.autoBlink === 'boolean') {
    state.stage.autoBlink = patch.autoBlink;
  }
  if (typeof patch.idleMotion === 'boolean') {
    state.stage.idleMotion = patch.idleMotion;
  }
  if (typeof patch.effectsEnabled === 'boolean') {
    state.stage.effectsEnabled = patch.effectsEnabled;
  }

  state.updatedAt = new Date().toISOString();
  broadcast({
    type: 'state_update',
    reason: 'stage_settings',
    state,
  });
}

async function serveFile(res, baseDir, relPath) {
  const resolved = path.resolve(baseDir, relPath);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(JSON.stringify(data));
}

function getBrainSnapshot() {
  return {
    llm: getPublicLlmConfig(),
    affect: {
      ...getAffectState(),
      mood: getAffectMoodLabel(),
    },
    pressure: getContextPressure('main'),
    stmTurns: getActiveStmTurns('main', 24),
    proposals: listProposals('pending', 25),
    facts: listActiveFacts(40),
    dreams: getRecentDreams(8),
    identityContext: getIdentityContext(),
    receipts: getRecentReceipts(15),
    sleepRunning: isSleepRunning(),
  };
}

function broadcastBrain() {
  broadcast({
    type: 'brain_update',
    brain: getBrainSnapshot(),
  });
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  if (req.method === 'GET' && pathname === '/') {
    return serveFile(res, PUBLIC_DIR, 'index.html');
  }
  if (req.method === 'GET' && pathname === '/stage') {
    return serveFile(res, PUBLIC_DIR, 'stage.html');
  }
  if (req.method === 'GET' && pathname === '/controls') {
    return serveFile(res, PUBLIC_DIR, 'controls.html');
  }
  if (req.method === 'GET' && pathname === '/assets/Steve.vrm') {
    return serveFile(res, ROOT_DIR, 'Steve.vrm');
  }
  if (req.method === 'GET' && pathname.startsWith('/vendor/')) {
    return serveFile(res, VENDOR_DIR, pathname.slice('/vendor/'.length));
  }
  if (req.method === 'GET' && pathname === '/api/poses') {
    return sendJson(res, 200, {
      poses: getRuntimePoses(),
      modelCatalog: getModelFacingCatalog(),
    });
  }
  if (req.method === 'GET' && pathname === '/api/state') {
    return sendJson(res, 200, {
      state,
      clients: getClientCounts(),
    });
  }
  if (req.method === 'POST' && pathname === '/api/pose') {
    try {
      const body = await readJsonBody(req);
      const result = applyPose(body.pose, {
        response: body.response ?? '',
        source: body.source ?? 'api',
      });
      if (!result.ok) {
        return sendJson(res, 400, result);
      }
      return sendJson(res, 200, result);
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'GET' && pathname === '/api/brain') {
    return sendJson(res, 200, { ok: true, brain: getBrainSnapshot() });
  }
  if (req.method === 'POST' && pathname === '/api/chat') {
    let streaming = false;
    const controller = new AbortController();
    const disconnected = () => {
      if (!res.writableEnded) controller.abort();
    };
    const sendEvent = (event, data) => {
      if (!res.destroyed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    res.on('close', disconnected);
    try {
      const body = await readJsonBody(req);
      streaming = body.stream === true;
      if (streaming) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders();
      }
      const result = await runGovernedTurn({
        message: body.message,
        speaker: body.speaker || 'Brad',
        mode: body.mode,
        thinking: body.thinking,
        signal: controller.signal,
        onProgress: streaming ? (event) => sendEvent(event.type, event) : undefined,
        applyPoseFn: applyPose,
        onBrainUpdate: broadcastBrain,
      });
      if (streaming) {
        sendEvent('done', { ...result, brain: getBrainSnapshot() });
        return res.end();
      }
      return sendJson(res, result.ok ? 200 : 502, { ...result, brain: getBrainSnapshot() });
    } catch (err) {
      if (controller.signal.aborted) return;
      if (streaming && res.headersSent) {
        sendEvent('error', { error: err.message || 'Chat request failed.' });
        return res.end();
      }
      return sendJson(res, 400, { ok: false, error: err.message || 'Invalid chat request.' });
    } finally {
      res.off('close', disconnected);
    }
  }
  if (req.method === 'POST' && pathname === '/api/sleep') {
    const result = await runSleepCycle({ trigger: 'manual' });
    broadcastBrain();
    return sendJson(res, result.ok ? 200 : 400, { ...result, brain: getBrainSnapshot() });
  }
  if (req.method === 'POST' && pathname === '/api/proposals/review') {
    try {
      const body = await readJsonBody(req);
      const result = reviewProposal(body.id, body.decision);
      broadcastBrain();
      return sendJson(res, result.ok ? 200 : 400, { ...result, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/facts') {
    try {
      const body = await readJsonBody(req);
      const fact = admitFact({
        key: body.key,
        fact: body.fact,
        category: body.category || 'general',
        provenance: 'operator_confirmed',
        confidence: 1.0,
      });
      if (!fact) return sendJson(res, 400, { ok: false, error: 'Both key and fact are required.' });
      broadcastBrain();
      return sendJson(res, 200, { ok: true, fact, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/facts/supersede') {
    try {
      const body = await readJsonBody(req);
      const ok = supersedeFactById(body.id);
      broadcastBrain();
      return sendJson(res, ok ? 200 : 404, { ok, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/llm/config') {
    try {
      const body = await readJsonBody(req);
      saveLlmConfig(body);
      broadcastBrain();
      return sendJson(res, 200, { ok: true, brain: getBrainSnapshot() });
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    }
  }
  if (req.method === 'POST' && pathname === '/api/llm/test') {
    try {
      const body = await readJsonBody(req);
      const result = await fetchUnslothModels(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 200, { ok: false, error: err.message || String(err), models: [] });
    }
  }

  if (req.method === 'GET') {
    const cleanRel = pathname.replace(/^\/+/, '');
    return serveFile(res, PUBLIC_DIR, cleanRel);
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method Not Allowed');
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.role = 'unknown';
  clients.add(ws);

  ws.send(
    JSON.stringify({
      type: 'init',
      poses: getRuntimePoses(),
      modelCatalog: getModelFacingCatalog(),
      state,
      brain: getBrainSnapshot(),
      clients: getClientCounts(),
    }),
  );

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      ws.send(JSON.stringify({ type: 'error', error: 'Invalid JSON message.' }));
      return;
    }

    if (msg.type === 'hello') {
      ws.role = ['stage', 'controls', 'agent'].includes(msg.role) ? msg.role : 'unknown';
      broadcast({ type: 'presence', state });
      return;
    }

    if (msg.type === 'set_pose') {
      const result = applyPose(msg.pose, {
        response: msg.response ?? '',
        source: msg.source ?? (ws.role === 'agent' ? 'ai' : 'human'),
      });
      if (!result.ok) {
        ws.send(JSON.stringify({ type: 'error', error: result.error }));
      }
      return;
    }

    if (msg.type === 'reset_neutral') {
      applyPose('neutral', { source: msg.source ?? 'human-reset' });
      return;
    }

    if (msg.type === 'set_stage') {
      updateStageSettings(msg.patch);
      return;
    }

    if (msg.type === 'trigger_burst') {
      broadcast({
        type: 'vfx_burst',
        kind: typeof msg.kind === 'string' ? msg.kind : 'fireworks',
      });
      return;
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    broadcast({ type: 'presence', state });
  });
});

server.listen(PORT, HOST, () => {
  const baseUrl = `http://${HOST}:${PORT}`;
  console.log(`Steve VTuber server listening at ${baseUrl}`);
  console.log(`  Stage (StreamYard tab): ${baseUrl}/stage`);
  console.log(`  Operator Controls:      ${baseUrl}/controls`);
});
