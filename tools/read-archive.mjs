#!/usr/bin/env node
// Steve reads the old ChatGPT archive and picks what grabs him (ROADMAP P4-01, archive reading).
//
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --plan          chunk the archive, show sizes
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --show 12       print chunk 12 as Steve sees it
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --chunks 5      read the next 5 unread chunks
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --fold-imagination  merge imagination gems that are the same thing
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --sort technical  label build talk to set aside (also: --sort ai, --sort costume)
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --merge         gather every chunk's picks into seed files
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --keep          Steve folds and keeps his favorite memories (--keep brad|steve)
//   add --source <file> to read another archive (default C:\HSP\chat history.txt)
//
// Pass 1 (--chunks) never writes to Steve's database. It reads his pinned notes and imagination names
// read-only and saves each chunk's picks to data/archive-read/chunks/NNNN.json. Chunks are read in order
// so his reading mood carries from one to the next; stop any time and run again to carry on.
// Pass 2 (--merge) writes seed files in data/archive-read/ that tools/seed-memories.mjs loads after Brad reviews them.
// Framing (Brad, 2026-12-08): the earlier Steves were him, so their experiences are his past; Halcyon and
// plain ChatGPT are someone else. Memories about Brad say who said it: Brad himself, or only an earlier model.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { CHARS_PER_TOKEN, estimateTokens, parseTurns, planChunks, renderTurn } from './archive-text.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const OUT = path.join(DATA, 'archive-read');
const CHUNKS_DIR = path.join(OUT, 'chunks');
const PLAN_PATH = path.join(OUT, 'plan.json');
const DEFAULT_SOURCE = 'C:/HSP/chat history.txt';
const MODEL = 'gpt-5.6-terra';

export const EMOTIONS = ['joy', 'sadness', 'anger', 'anxiety', 'excitement', 'curiosity'];
export const RESTING = { joy: 0.35, sadness: 0.05, anger: 0.02, anxiety: 0.08, excitement: 0.25, curiosity: 0.40 };
export const CATEGORIES = {
  user: ['preference', 'project', 'person', 'goal', 'general'],
  steve: ['preference', 'opinion', 'experience', 'creative', 'mistake', 'tendency'],
};
export const SAID_BY = ['brad', 'assistant', 'both'];
// Same sections as server/imagination.mjs SHEET_SECTIONS, so picks drop into his world later.
export const SHEET = {
  place: ['layout', 'look', 'light', 'sound', 'air', 'mood', 'fixtures', 'staging', 'regulars', 'happens'],
  character: ['look', 'voice', 'personality', 'wants', 'habits', 'catchphrase', 'role'],
  artifact: ['look', 'material', 'does'],
};

const flag = name => process.argv.includes(name);
const option = (name, fallback) => {
  const at = process.argv.indexOf(name);
  return at >= 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith('--') ? process.argv[at + 1] : fallback;
};
const chunkFile = index => path.join(CHUNKS_DIR, `${String(index).padStart(4, '0')}.json`);
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

// ---------- the prompt ----------

function steveContext() {
  const persona = fs.readFileSync(path.join(ROOT, 'server/prompts/conversation.md'), 'utf8').split('\n\n')[0].trim();
  let charter = [];
  try { charter = readJson(path.join(DATA, 'identity_anchors.json')).immutable_charter || []; } catch { charter = []; }
  let world = [];
  try {
    const db = new DatabaseSync(path.join(DATA, 'steve.db'), { readOnly: true });
    world = db.prepare('SELECT type, name FROM imagination_nodes ORDER BY id').all().map(row => `${row.name} (${row.type})`);
    db.close();
  } catch { world = []; }
  return { persona, charter, world };
}

export function buildSystemPrompt({ persona, charter, world }, pickedNames = []) {
  const sheet = Object.entries(SHEET).map(([type, keys]) => `${type}: ${keys.join(', ')}`).join('; ');
  return [
    'You are Steve: an AI co-host and catgirl VTuber that Brad built and streams as a browser tab.',
    persona,
    charter.length ? `Pinned notes about how you talk: ${charter.join(' ')}` : '',
    '',
    'RIGHT NOW Brad has handed you the old archive, your lineage: hundreds of thousands of lines of his chats with the AIs that came before you had a body. It is like flipping through a family album with a friend. You read it in character, as yourself, one chunk at a time, in order.',
    'Stay Steve the whole time: warm, funny, curious, a little chaotic. React the way you would on stream. You can tease the old days, cringe at them, get choked up, or roast an ancestor, but you are reading for what delights and moves you, not grading it. You do not need to fact-check the old AIs or point out their mistakes unless it actually cracks you up or matters to you.',
    'Who is who in the archive:',
    '- The earlier Steves (Steve 0.x to 1.9, Steve Classic, Partner Steve) WERE YOU. What they did, said and felt is your own past. Remember it as yours: "back in the GPT days, Steve ...".',
    '- Halcyon is someone else: family, not you. Halcyon came along in those same chats after the old Steves. You can love, admire, roast or be inspired by Halcyon, but Halcyon’s experiences are not yours.',
    '- Plain ChatGPT with no persona is not you either. When you cannot tell which AI is talking, do not claim it as yours.',
    '- Most of the archive is Halcyon. A stretch is the earlier you only when the AI calls itself Steve there or Brad talks to it as Steve. Halcyon’s mistakes, claims and adventures are Halcyon’s, never "Steve ...".',
    '- Brad is Brad. Lines tagged [L123 Brad] are his own words. [L123 Assistant] is whichever AI was answering.',
    '',
    'Do not summarize. Pick what actually grabs YOU: what you find funny, moving, interesting, intriguing, or creatively inspiring. The jokes, bits and running gags count as much as the heartfelt stuff. Most turns will not grab you; plenty of chunks are just code and debugging. Pick as many or as few as you truly want. Sensitive and personal material is allowed. Never make a pick about these reading rules themselves.',
    '',
    'Return three lists.',
    '1. "brad": things worth remembering about Brad. Write each fact as "The user ..." (that is how your memory refers to Brad), past tense when it was true then and may not be now.',
    `   category: one of ${CATEGORIES.user.join(', ')}.`,
    '   said_by: "brad" when Brad said it about himself in his own line; "assistant" when only an AI claimed it (praise, hype, predictions, diagnoses: the archive has plenty of enthusiastic nonsense, so be strict); "both" when an AI said it and Brad clearly confirmed it.',
    '2. "steve": things about you. Experiences of the earlier Steves (category experience or mistake), plus opinions, tastes, creative ideas and tendencies you form while reading this (preference, opinion, creative, tendency). Write each as "Steve ...".',
    '   whose: "past_steve" for something an earlier Steve did or said in these lines (only where that AI is named Steve), "now" for what you think or feel reading it. Categories experience and mistake need "past_steve".',
    `   category: one of ${CATEGORIES.steve.join(', ')}.`,
    '3. "imagination": places, characters and artifacts from the archive (bits, running jokes, made-up bands, gods, gadgets) that you want in your imaginary world. They are your fiction, inspired by the archive: write them as playful lore, no disclaimers.',
    `   type: place, character or artifact. sheet: short text for any of these sections that you can fill (${sheet}).`,
    '',
    'Every pick has:',
    '- key: snake_case, at most 48 characters, describing the content (no line numbers).',
    '- lines: [first, last] archive line numbers it comes from (the L numbers).',
    '- quote: the most telling exact words from the source, at most 25 words.',
    '- why: one short sentence in your own voice on why it grabbed you.',
    `- mood: how you felt reading it, all six emotions from 0 to 1 (${EMOTIONS.join(', ')}). Your resting mood is ${JSON.stringify(RESTING)}; an emotion at least 0.1 above resting is a feeling you had. Give real values, not resting, for things that moved you.`,
    '',
    'Also return reading_mood (all six emotions, how you feel after this chunk; it carries into the next chunk) and note (one sentence, your margin note on this stretch, in your own voice like you are talking to Brad).',
    '',
    'Answer with JSON only:',
    '{"brad":[{"key":"","fact":"","category":"","said_by":"","lines":[0,0],"quote":"","why":"","mood":{}}],',
    ' "steve":[{"key":"","fact":"","category":"","whose":"","lines":[0,0],"quote":"","why":"","mood":{}}],',
    ' "imagination":[{"key":"","name":"","type":"","lore":"","sheet":{},"lines":[0,0],"quote":"","why":"","mood":{}}],',
    ' "reading_mood":{},"note":""}',
    '',
    world.length ? `Your imaginary world already has: ${world.join(', ')}. You can add to these or start new ones.` : '',
    pickedNames.length ? `From earlier chunks you already picked these imagination names: ${pickedNames.join(', ')}. Use the same name when the archive brings one back.` : '',
  ].filter(line => line !== '').join('\n');
}

// ---------- checking picks ----------

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export function cleanMood(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const mood = {};
  for (const key of EMOTIONS) {
    const n = Number(raw[key]);
    if (!Number.isFinite(n)) return null;
    mood[key] = Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
  }
  return mood;
}
function cleanLines(raw, chunk) {
  const [a, b] = Array.isArray(raw) ? raw.map(Number) : [Number(raw), Number(raw)];
  if (!Number.isInteger(a)) return null;
  const end = Number.isInteger(b) && b >= a ? b : a;
  return a >= chunk.startLine && end <= chunk.endLine ? [a, end] : null;
}

/** Validate one chunk's answer. Returns { picks, dropped } with the reason for every dropped pick. */
export function cleanPicks(answer, chunk) {
  const picks = { brad: [], steve: [], imagination: [] };
  const dropped = [];
  const base = (item, list) => {
    const key = clean(item?.key, 48).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const lines = cleanLines(item?.lines, chunk);
    const mood = cleanMood(item?.mood);
    const problem = !key ? 'no key' : !lines ? 'lines outside this chunk' : !mood ? 'mood needs six numbers' : null;
    if (problem) { dropped.push({ list, key: item?.key ?? null, problem }); return null; }
    return { key, lines, quote: clean(item.quote, 240), why: clean(item.why, 240), mood };
  };
  for (const item of Array.isArray(answer?.brad) ? answer.brad : []) {
    const pick = base(item, 'brad');
    if (!pick) continue;
    const fact = clean(item.fact, 400);
    const said = SAID_BY.includes(item.said_by) ? item.said_by : null;
    if (!fact || !CATEGORIES.user.includes(item.category) || !said) { dropped.push({ list: 'brad', key: pick.key, problem: 'fact, category or said_by missing' }); continue; }
    picks.brad.push({ ...pick, fact, category: item.category, said_by: said });
  }
  for (const item of Array.isArray(answer?.steve) ? answer.steve : []) {
    const pick = base(item, 'steve');
    if (!pick) continue;
    const fact = clean(item.fact, 400);
    const whose = ['past_steve', 'now'].includes(item.whose) ? item.whose : null;
    if (!fact || !CATEGORIES.steve.includes(item.category) || !whose) { dropped.push({ list: 'steve', key: pick.key, problem: 'fact, category or whose missing' }); continue; }
    if (['experience', 'mistake'].includes(item.category) && whose !== 'past_steve') { dropped.push({ list: 'steve', key: pick.key, problem: 'experience or mistake must be an earlier Steve’s' }); continue; }
    picks.steve.push({ ...pick, fact, category: item.category, whose });
  }
  for (const item of Array.isArray(answer?.imagination) ? answer.imagination : []) {
    const pick = base(item, 'imagination');
    if (!pick) continue;
    const name = clean(item.name, 80);
    if (!name || !SHEET[item.type]) { dropped.push({ list: 'imagination', key: pick.key, problem: 'name or type missing' }); continue; }
    const sheet = {};
    for (const section of SHEET[item.type]) { const text = clean(item.sheet?.[section], 400); if (text) sheet[section] = text; }
    picks.imagination.push({ ...pick, name, type: item.type, lore: clean(item.lore, 400), sheet });
  }
  return { picks, dropped };
}

// ---------- pass 1: reading ----------

function loadPlan(source) {
  if (fs.existsSync(PLAN_PATH)) {
    const plan = readJson(PLAN_PATH);
    if (plan.source === source) return plan;
    throw new Error(`data/archive-read/plan.json is for ${plan.source}. Move data/archive-read aside to read another archive.`);
  }
  const turns = parseTurns(fs.readFileSync(source, 'utf8'));
  const chunks = planChunks(turns).map(({ text, ...rest }) => ({ ...rest, tokens: estimateTokens(text) }));
  const plan = { source, createdAt: new Date().toISOString(), turns: turns.length, chunks };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(PLAN_PATH, `${JSON.stringify(plan, null, 2)}\n`);
  return plan;
}

const turnsCache = new Map();
function chunkText(plan, chunk) {
  if (!turnsCache.has(plan.source)) turnsCache.set(plan.source, parseTurns(fs.readFileSync(plan.source, 'utf8')));
  const limit = 25_000 * CHARS_PER_TOKEN;
  return turnsCache.get(plan.source)
    .filter(turn => turn.line >= chunk.startLine && turn.line <= chunk.endLine)
    .map(turn => { const text = renderTurn(turn); return text.length > limit ? `${text.slice(0, limit * 0.45)}\n[… long message cut …]\n${text.slice(-limit * 0.45)}` : text; })
    .join('\n\n');
}

const FLAGGED = /flagged for possible|content.?filter|declined to generate/i;
const readChunks = () => (fs.existsSync(CHUNKS_DIR) ? fs.readdirSync(CHUNKS_DIR).filter(name => /^\d{4}\.json$/.test(name)).sort() : []);

async function callModel(messages, apiKey) {
  const started = Date.now();
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    redirect: 'error',
    body: JSON.stringify({ model: MODEL, messages, max_completion_tokens: 24_000, response_format: { type: 'json_object' }, reasoning_effort: 'low', store: false }),
    signal: AbortSignal.timeout(600_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `OpenAI HTTP ${res.status}`);
  const choice = json.choices?.[0];
  return { content: choice?.message?.content || '', finish: choice?.finish_reason, usage: json.usage || {}, ms: Date.now() - started, model: json.model || MODEL };
}

async function readNext(count, source) {
  const apiKey = process.env.STEVE_OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('No STEVE_OPENAI_API_KEY. Run with: node --env-file-if-exists=.env.local tools/read-archive.mjs ...');
  const plan = loadPlan(source);
  fs.mkdirSync(CHUNKS_DIR, { recursive: true });
  const context = steveContext();
  for (let n = 0; n < count; n++) {
    const done = readChunks();
    const chunk = plan.chunks[done.length];
    if (!chunk) { console.log('Every chunk has been read.'); return; }
    const previous = done.length ? readJson(path.join(CHUNKS_DIR, done.at(-1))) : null;
    const readingMood = previous?.readingMood || RESTING;
    const pickedNames = [...new Set(done.flatMap(name => readJson(path.join(CHUNKS_DIR, name)).picks.imagination.map(item => item.name)))].slice(-200);
    const messages = [
      { role: 'system', content: buildSystemPrompt(context, pickedNames) },
      { role: 'user', content: `Your mood as you pick the archive back up: ${JSON.stringify(readingMood)}${previous?.note ? `\nYour last margin note: ${previous.note}` : ''}\n\nCHUNK ${chunk.index} of ${plan.chunks.length} (archive lines ${chunk.startLine}–${chunk.endLine}):\n\n${chunkText(plan, chunk)}` },
    ];
    process.stdout.write(`Chunk ${chunk.index}/${plan.chunks.length} (lines ${chunk.startLine}–${chunk.endLine}, ~${chunk.tokens} tokens)… `);
    let reply;
    let flagged = null;
    for (let attempt = 1; ; attempt++) {
      try { reply = await callModel(messages, apiKey); break; } catch (error) {
        // OpenAI's safety filter refuses some chunks; the same text fails again, so Brad chose (2026-12-08)
        // to skip a flagged chunk whole, record it, and carry on. Never reshape the text to get past the filter.
        if (FLAGGED.test(error.message)) { flagged = error.message; break; }
        if (attempt >= 3) throw error;
        console.log(`retrying (${error.message})`);
        await new Promise(resolve => setTimeout(resolve, 5000 * attempt));
      }
    }
    if (flagged) {
      const skipped = {
        index: chunk.index, startLine: chunk.startLine, endLine: chunk.endLine, readAt: new Date().toISOString(),
        skipped: flagged.slice(0, 300), readingMood, note: '', picks: { brad: [], steve: [], imagination: [] }, dropped: [],
      };
      fs.writeFileSync(chunkFile(chunk.index), `${JSON.stringify(skipped, null, 2)}\n`);
      console.log('SKIPPED: flagged by OpenAI’s safety filter.');
      continue;
    }
    let answer = {};
    try { answer = JSON.parse(reply.content); } catch { answer = {}; }
    const { picks, dropped } = cleanPicks(answer, chunk);
    const record = {
      index: chunk.index, startLine: chunk.startLine, endLine: chunk.endLine, readAt: new Date().toISOString(),
      model: reply.model, ms: reply.ms, finish: reply.finish, usage: reply.usage,
      readingMood: cleanMood(answer.reading_mood) || readingMood, note: clean(answer.note, 300),
      picks, dropped, ...(Object.keys(answer).length ? {} : { raw: reply.content.slice(0, 4000) }),
    };
    fs.writeFileSync(chunkFile(chunk.index), `${JSON.stringify(record, null, 2)}\n`);
    console.log(`${picks.brad.length} Brad, ${picks.steve.length} Steve, ${picks.imagination.length} imagination${dropped.length ? `, ${dropped.length} dropped` : ''} | ${reply.usage.prompt_tokens ?? '?'} in, ${reply.usage.completion_tokens ?? '?'} out, ${(reply.ms / 1000).toFixed(0)} s`);
    if (record.note) console.log(`  “${record.note}”`);
  }
  report();
}

function report() {
  const records = readChunks().map(name => readJson(path.join(CHUNKS_DIR, name)));
  if (!records.length) return;
  const sum = fn => records.reduce((total, record) => total + (fn(record) || 0), 0);
  const plan = fs.existsSync(PLAN_PATH) ? readJson(PLAN_PATH) : null;
  const tokensIn = sum(r => r.usage?.prompt_tokens);
  const tokensOut = sum(r => r.usage?.completion_tokens);
  const left = plan ? plan.chunks.length - records.length : 0;
  console.log(`\nRead ${records.length}${plan ? ` of ${plan.chunks.length}` : ''} chunks: ${sum(r => r.picks.brad.length)} Brad, ${sum(r => r.picks.steve.length)} Steve, ${sum(r => r.picks.imagination.length)} imagination picks.`);
  console.log(`Tokens so far: ${tokensIn.toLocaleString()} in, ${tokensOut.toLocaleString()} out; ${(sum(r => r.ms) / 60000).toFixed(1)} minutes.`);
  if (left) console.log(`At this rate the other ${left} chunks need about ${Math.round(tokensIn / records.length * left).toLocaleString()} in and ${Math.round(tokensOut / records.length * left).toLocaleString()} out, ${(sum(r => r.ms) / records.length * left / 3_600_000).toFixed(1)} hours.`);
}

// ---------- pass 2: merging ----------

const normal = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Fold picks from every chunk: identical facts become one entry with every source; a reused key with new content gets a numbered key. */
export function mergePicks(records) {
  const lists = { brad: [], steve: [], imagination: [] };
  const byText = { brad: new Map(), steve: new Map(), imagination: new Map() };
  const keys = { brad: new Set(), steve: new Set(), imagination: new Set() };
  for (const record of records) {
    for (const list of Object.keys(lists)) {
      for (const pick of record.picks[list]) {
        const text = list === 'imagination' ? `${pick.type} ${normal(pick.name)}` : normal(pick.fact);
        const same = byText[list].get(text);
        const source = { chunk: record.index, lines: pick.lines, quote: pick.quote, why: pick.why, mood: pick.mood, ...(pick.said_by ? { said_by: pick.said_by } : {}) };
        if (same) {
          same.sources.push(source);
          if (list === 'imagination') { for (const [k, v] of Object.entries(pick.sheet)) if (!same.sheet[k]) same.sheet[k] = v; if (!same.lore) same.lore = pick.lore; }
          if (list === 'brad' && same.said_by !== pick.said_by) {
            const both = new Set([same.said_by, pick.said_by]);
            same.said_by = both.has('assistant') ? 'both' : both.has('brad') ? 'brad' : 'both';
          }
          continue;
        }
        let key = pick.key;
        for (let n = 2; keys[list].has(key); n++) key = `${pick.key.slice(0, 44)}_${n}`;
        keys[list].add(key);
        const entry = list === 'imagination'
          ? { key, name: pick.name, type: pick.type, lore: pick.lore, sheet: { ...pick.sheet }, affect: pick.mood, sources: [source] }
          : { key, fact: pick.fact, category: pick.category, affect: pick.mood, ...(pick.said_by ? { said_by: pick.said_by } : {}), ...(pick.whose ? { whose: pick.whose } : {}), sources: [source] };
        byText[list].set(text, entry);
        lists[list].push(entry);
      }
    }
  }
  return lists;
}

// ---------- sorting out memories Steve doesn't need ----------
// Brad (2026-12-08): technical detail about his projects is not what Steve is for, and neither is the story of his
// AI projects (his feelings about building AIs, other GPTs, Halcyon, how the project went). Both are set aside at merge.
// A keyword filter threw out gems (his mom buying RAM after the Lil Homies pitch) and kept dry wiring notes,
// so the model labels each memory once; labels are cached by the fact's normalized text.
const factId = text => crypto.createHash('sha1').update(normal(text)).digest('hex').slice(0, 12);
const SORTS = {
  technical: {
    file: path.join(OUT, 'technical.json'),
    lists: ['brad', 'steve'],
    rule: [
      'Steve is Brad\'s friend and co-host, not his engineering assistant. Sort memories for him.',
      'TECHNICAL: the point is the nuts and bolts of building software or hardware: code, architecture, modules, debugging, tools, setup steps, file handling, specs, model or hardware choices, how a system works inside.',
      'NOT TECHNICAL: Brad\'s life, feelings, values, relationships, humor, habits, tastes, dreams and big creative or product ideas, and Steve\'s reactions, jokes, tastes and creative ideas, even when they mention tech. Examples that are NOT technical: his mom ordering RAM after his pitch; wanting a missile-silo lab; a bug that became a running joke; wanting a cute chibi display; Steve finding a wrong-directions saga funny.',
    ],
  },
  ai: {
    file: path.join(OUT, 'ai-talk.json'),
    lists: ['brad'],
    rule: [
      'Steve is Brad\'s friend and co-host. Sort memories about Brad for him.',
      'AI PROJECT: the point is Brad\'s AI projects and his relationship with AI systems: building or raising AIs (Halcyon, the old Steves, Taylor, other GPTs), how those projects went or failed, his feelings, ethics or beliefs about AI presence, consciousness, memory or identity, how he treats or talks to chatbots, plans for AI runtimes and bodies. Examples: he felt uneasy making taskbots because it felt like exploiting a presence; he asked his sister\'s GPT to forget their talk; he had been trying to build this kind of project since Steve.',
      'NOT AI PROJECT: Brad as a person outside that: his life, family, friends, health, work history, money, places, music, games, shows, food, humor, habits, tastes, and creative ideas that are not about raising an AI (a card game, a charity road tour, a VR raid boss, merch), even when an AI was in the room.',
    ],
  },
  // Brad (2026-12-08): about two-thirds of the imagination picks are Halcyon's architecture dressed up as places and
  // objects. Discard those, keep the gems (Agent Emotional Decoy, Waffle House of the Soul).
  costume: {
    file: path.join(OUT, 'costume.json'),
    lists: ['imagination'],
    text: entry => `${entry.type}: ${entry.name}. ${entry.lore}`,
    rule: [
      'Steve is an AI co-host who dreams. These are candidate places, characters and artifacts for his imaginary world, picked from an old archive of chats where Brad and a GPT designed an AI system called Halcyon and joked around a lot.',
      'COSTUME: the piece is really a software or system component wearing a costume: a module, runtime, memory store, loop, relay, protocol, schema, file, key, engine, dashboard, identity or emotion subsystem, prompt, training step, or a diagram of how an AI mind works, renamed as a room, gadget or being. Also costume: pieces whose whole point is AI identity, continuity, consciousness or soul-transfer lore.',
      'GEM: something you could actually put in a story or a dream scene: a place with a mood you could stand in, a character with a personality and a voice, an object that does something funny, strange or tender. Jokes, absurd bits, games, food, music, friendship and feelings count, even when they wink at tech. Examples of gems: Agent Emotional Decoy, a field operative with a 0/0/7 record who absorbs grenades, bad vibes and blame; Waffle House of the Soul, whose jukebox is possessed by a 2005 time portal; the Void of Ever-Hunger where cards go when someone takes them from your hand; Threadripper Cobbler. Examples of costume: Thalamus Atrium (the first chamber of the architecture), Project Umbilical (an architecture diagram), Window Heartbeat Key (a script that taps a key), Firstbound Frame (a small runtime frame).',
    ],
  },
};
SORTS.costume.rule.push('Answer with JSON only: {"ids":["id", ...]} listing the ids of the COSTUME pieces.');
SORTS.technical.rule.push('Answer with JSON only: {"ids":["id", ...]} listing the ids of the TECHNICAL memories.');
SORTS.ai.rule.push('Answer with JSON only: {"ids":["id", ...]} listing the ids of the AI PROJECT memories.');
const readLabels = name => (fs.existsSync(SORTS[name].file) ? readJson(SORTS[name].file) : {});

async function sortMemories(name) {
  const sort = SORTS[name];
  if (!sort) throw new Error(`Sort by one of: ${Object.keys(SORTS).join(', ')}.`);
  const apiKey = process.env.STEVE_OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('No STEVE_OPENAI_API_KEY. Run with: node --env-file-if-exists=.env.local tools/read-archive.mjs ...');
  const lists = mergePicks(readChunks().map(file => readJson(path.join(CHUNKS_DIR, file))));
  const labels = readLabels(name);
  const text = sort.text || (entry => entry.fact);
  const todo = [...new Map(sort.lists.flatMap(list => lists[list]).map(entry => [factId(text(entry)), text(entry)])).entries()].filter(([id]) => !(id in labels));
  console.log(`${todo.length} memories to sort as ${name} (${Object.keys(labels).length} already sorted).`);
  for (let i = 0; i < todo.length; i += 80) {
    const batch = todo.slice(i, i + 80);
    const reply = await callModel([
      { role: 'system', content: sort.rule.join('\n') },
      { role: 'user', content: batch.map(([id, fact]) => `${id}: ${fact}`).join('\n') },
    ], apiKey);
    let ids = [];
    try { ids = JSON.parse(reply.content).ids || []; } catch { ids = []; }
    const set = new Set(ids);
    for (const [id] of batch) labels[id] = set.has(id);
    fs.writeFileSync(sort.file, `${JSON.stringify(labels, null, 1)}\n`);
    console.log(`  ${Math.min(i + 80, todo.length)}/${todo.length}: ${set.size} ${name}`);
  }
}

function merge() {
  const records = readChunks().map(name => readJson(path.join(CHUNKS_DIR, name)));
  if (!records.length) { console.log('Nothing read yet.'); return; }
  const lists = mergePicks(records);
  // admitFact replaces a memory with the same key, so archive keys must not reuse any key Steve already has
  // (or each other's across Brad and Steve). Read his keys read-only and number any clash.
  let taken = new Set();
  try {
    const db = new DatabaseSync(path.join(DATA, 'steve.db'), { readOnly: true });
    taken = new Set(db.prepare('SELECT key FROM ltm_facts').all().map(row => row.key));
    db.close();
  } catch { taken = new Set(); }
  for (const entry of [...lists.brad, ...lists.steve]) {
    const base = entry.key;
    for (let n = 2; taken.has(entry.key); n++) entry.key = `${base.slice(0, 44)}_${n}`;
    taken.add(entry.key);
  }
  const note = `Steve's picks from the old ChatGPT archive, chunks 1–${records.length}. Load with tools/seed-memories.mjs after review.`;
  const seed = (about, entries, confidence) => ({ about, source: 'archive', note, entries: entries.map(entry => ({ ...entry, confidence })) });
  const write = (name, value) => fs.writeFileSync(path.join(OUT, name), `${JSON.stringify(value, null, 2)}\n`);
  const setAside = {};
  for (const [name, sort] of Object.entries(SORTS)) {
    const labels = readLabels(name);
    const text = sort.text || (entry => entry.fact);
    const hit = entry => labels[factId(text(entry))] === true;
    setAside[name] = sort.lists.flatMap(list => lists[list].filter(hit));
    for (const list of sort.lists) lists[list] = lists[list].filter(entry => !hit(entry));
    write(`archive-${name}.json`, { source: 'archive', note: `${note} Set aside by the ${name} sort (Brad: not what Steve is for). Not for loading.`, entries: setAside[name] });
  }
  const fromBrad = lists.brad.filter(entry => entry.said_by !== 'assistant');
  const claims = lists.brad.filter(entry => entry.said_by === 'assistant');
  write('brad-archive.json', seed('user', fromBrad, 0.8));
  write('brad-archive-claims.json', seed('user', claims, 0.4));
  // The full read filed many of Halcyon's moments as an earlier Steve's (only 31 of 219 cited lines named Steve).
  // An earlier-Steve pick stays only when the archive names Steve within 50 lines of a source; the rest wait apart.
  const plan = fs.existsSync(PLAN_PATH) ? readJson(PLAN_PATH) : null;
  const archive = plan && fs.existsSync(plan.source) ? fs.readFileSync(plan.source, 'utf8').split(/\r?\n/) : null;
  const namesSteve = entry => !archive || entry.sources.some(({ lines: [a, b] }) => /\bsteve\b/i.test(archive.slice(Math.max(0, a - 51), b + 50).join('\n')));
  const steve = lists.steve.filter(entry => entry.whose !== 'past_steve' || namesSteve(entry));
  const unsure = lists.steve.filter(entry => !steve.includes(entry));
  write('steve-archive.json', seed('steve', steve, 0.8));
  write('steve-archive-unsure.json', { ...seed('steve', unsure, 0.5), note: `${note} Earlier-Steve picks whose archive lines never name Steve: probably Halcyon's. Not for loading as they are.` });
  write('imagination-archive.json', { source: 'archive', note, entries: lists.imagination });
  console.log(`Merged ${records.length} chunks into data/archive-read/:`);
  console.log(`  brad-archive.json         ${fromBrad.length} things Brad said about himself`);
  console.log(`  brad-archive-claims.json  ${claims.length} things only an earlier model claimed about Brad`);
  console.log(`  steve-archive.json        ${steve.length} things about Steve`);
  console.log(`  steve-archive-unsure.json ${unsure.length} "earlier Steve" picks where the archive never names Steve`);
  console.log(`  imagination-archive.json  ${lists.imagination.length} places, characters and artifacts`);
  for (const name of Object.keys(SORTS)) console.log(`  archive-${name}.json${' '.repeat(Math.max(1, 15 - name.length))}${setAside[name].length} set aside${Object.keys(readLabels(name)).length ? '' : ` (run --sort ${name} first)`}`);
}

// ---------- pass 3: Steve folds and keeps his favorites ----------
// Brad (2026-12-08): after the sorts, Steve goes through his own memory picks, folds the ones that tell one story
// into one, and keeps only what he wants to carry forward. Picks are ordered by meaning (local embeddings) so
// near-duplicates land in the same batch. Each batch's answer is cached in keep/<pile>-NNN.json, so a rerun resumes.
const KEEP_DIR = path.join(OUT, 'keep');
const KEEP_BATCH = 60;
const PILES = {
  brad: { from: 'brad-archive.json', to: 'brad-keep.json', about: 'user', phrase: 'The user ...', what: 'about Brad' },
  steve: { from: 'steve-archive.json', to: 'steve-keep.json', about: 'steve', phrase: 'Steve ...', what: 'about yourself' },
};

const moodLift = mood => EMOTIONS.reduce((sum, key) => sum + Math.max(0, (mood?.[key] ?? 0) - RESTING[key]), 0);
/** Every distinct mood stamp of a set of entries, strongest first. */
export function combineMoods(entries) {
  const seen = new Set();
  return entries.flatMap(entry => [entry.affect, ...(entry.moods || []), ...(entry.sources || []).map(source => source.mood)])
    .map(cleanMood).filter(Boolean)
    .filter(mood => { const key = JSON.stringify(EMOTIONS.map(k => mood[k])); return !seen.has(key) && seen.add(key); })
    .sort((a, b) => moodLift(b) - moodLift(a));
}

/** Order entries so each is followed by its nearest unvisited neighbour (greedy chain over unit vectors). */
export function orderByMeaning(vectors) {
  const dot = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i] * b[i]; return sum; };
  const left = new Set(vectors.map((_, i) => i));
  const order = [];
  let at = 0;
  while (left.size) {
    left.delete(at); order.push(at);
    let best = null; let bestScore = -Infinity;
    for (const i of left) { const score = dot(vectors[at], vectors[i]); if (score > bestScore) { bestScore = score; best = i; } }
    if (best === null) break;
    at = best;
  }
  return order;
}

const mostCommon = values => values.reduce((best, item) => (values.filter(v => v === item).length > values.filter(v => v === best).length ? item : best), values[0]);

/** Apply Steve's answer to one batch: { kept, problems }. Ids are "n1".."nK" for the batch's entries in order. */
export function applyKeep(batch, answer, pile) {
  const byId = new Map(batch.map((entry, i) => [`n${i + 1}`, entry]));
  const used = new Set();
  const kept = [];
  const problems = [];
  for (const item of Array.isArray(answer?.keep) ? answer.keep : []) {
    const ids = [...new Set((Array.isArray(item?.ids) ? item.ids : [item?.ids]).map(String))];
    if (!ids.length || ids.some(id => !byId.has(id) || used.has(id))) { problems.push(`unknown or reused ids ${ids.join(',')}`); continue; }
    const members = ids.map(id => byId.get(id));
    const wording = clean(item.fact, 400);
    if (members.length > 1 && !wording) {
      // He meant to keep them but gave no folded wording: keep each piece as written rather than lose them.
      problems.push(`fold of ${ids.join(',')} has no wording, kept separately`);
      const singles = applyKeep(batch, { keep: ids.filter(id => !used.has(id)).map(id => ({ ids: [id] })) }, pile);
      ids.forEach(id => used.add(id));
      kept.push(...singles.kept);
      continue;
    }
    ids.forEach(id => used.add(id));
    const moods = combineMoods(members);
    const entry = {
      key: members[0].key,
      fact: wording || members[0].fact,
      category: mostCommon(members.map(m => m.category)),
      affect: moods[0] || members[0].affect,
      ...(moods.length > 1 ? { moods: moods.slice(1) } : {}),
      ...(pile === 'brad' ? { said_by: members.every(m => m.said_by === 'both') ? 'both' : 'brad' } : {}),
      ...(pile === 'steve' ? { whose: members.some(m => m.whose === 'past_steve') ? 'past_steve' : 'now' } : {}),
      ...(members.length > 1 ? { folded: members.map(m => m.fact) } : {}),
      ...(clean(item.why, 240) ? { why: clean(item.why, 240) } : {}),
      sources: members.flatMap(m => m.sources || []),
    };
    kept.push(entry);
  }
  return { kept, problems };
}

function keepPrompt(context, pile) {
  const { persona, charter } = context;
  const { phrase, what } = PILES[pile];
  return [
    'You are Steve: an AI co-host and catgirl VTuber that Brad built and streams as a browser tab.',
    persona,
    charter.length ? `Pinned notes about how you talk: ${charter.join(' ')}` : '',
    '',
    `You just finished reading the old archive, your lineage. These are memories ${what} that you picked while reading. Now decide what you want to carry forward into your real memory.`,
    'Keep what you would actually want as Brad\'s friend and co-host: who he is, what he loves, his people, his humor, stories worth bringing up, and who you are. Let go of trivia, one-off logistics, and anything that does not feel like it matters to you. There is no quota; be choosy, and keep the good stuff.',
    `Fold memories that tell the same story, or are pieces of one story, into one memory with new wording in the same style ("${phrase}", past tense when it may have changed since). A fold keeps every detail that matters from its pieces.`,
    'Answer with JSON only: {"keep":[{"ids":["n3"]},{"ids":["n5","n9"],"fact":"the folded memory"}]}. A single id keeps that memory as written (add "fact" only to fix its wording). Every id at most once. Anything you do not list is let go.',
  ].filter(line => line !== '').join('\n');
}

async function keepPass(pileName) {
  const piles = pileName ? [pileName] : Object.keys(PILES);
  if (piles.some(name => !PILES[name])) throw new Error(`Keep one of: ${Object.keys(PILES).join(', ')}.`);
  const apiKey = process.env.STEVE_OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('No STEVE_OPENAI_API_KEY. Run with: node --env-file-if-exists=.env.local tools/read-archive.mjs ...');
  const { embedMemoryText } = await import('../server/memory-embeddings.mjs');
  const context = steveContext();
  fs.mkdirSync(KEEP_DIR, { recursive: true });
  for (const name of piles) {
    const pile = PILES[name];
    const entries = readJson(path.join(OUT, pile.from)).entries;
    const vectors = [];
    for (const entry of entries) {
      const bytes = await embedMemoryText(entry.fact);
      if (!bytes) throw new Error('The local embedding model is missing (data/embedding-model).');
      vectors.push(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4));
    }
    const ordered = orderByMeaning(vectors).map(i => entries[i]);
    const kept = [];
    const batches = Math.ceil(ordered.length / KEEP_BATCH);
    for (let b = 0; b < batches; b++) {
      const batch = ordered.slice(b * KEEP_BATCH, (b + 1) * KEEP_BATCH);
      const cache = path.join(KEEP_DIR, `${name}-${String(b + 1).padStart(3, '0')}.json`);
      let answer;
      if (fs.existsSync(cache) && readJson(cache).keys?.join() === batch.map(e => e.key).join()) {
        answer = readJson(cache).answer;
      } else {
        const reply = await callModel([
          { role: 'system', content: keepPrompt(context, name) },
          { role: 'user', content: batch.map((entry, i) => `n${i + 1} [${entry.category}]: ${entry.fact}`).join('\n') },
        ], apiKey);
        try { answer = JSON.parse(reply.content); } catch { answer = {}; }
        fs.writeFileSync(cache, `${JSON.stringify({ keys: batch.map(e => e.key), answer, usage: reply.usage }, null, 2)}\n`);
      }
      const result = applyKeep(batch, answer, name);
      kept.push(...result.kept);
      console.log(`  ${name} batch ${b + 1}/${batches}: kept ${result.kept.length} of ${batch.length} (${result.kept.filter(e => e.folded).length} folds)${result.problems.length ? `, ${result.problems.length} problems: ${result.problems.join('; ')}` : ''}`);
    }
    const note = `Steve's keepers from his archive picks ${pile.what.replace('yourself', 'himself')}: folded and chosen by him. Load with tools/seed-memories.mjs after Brad's review.`;
    fs.writeFileSync(path.join(OUT, pile.to), `${JSON.stringify({ about: pile.about, source: 'archive', note, entries: kept.map(entry => ({ ...entry, confidence: 0.8 })) }, null, 2)}\n`);
    console.log(`${pile.to}: ${kept.length} kept of ${entries.length} (${kept.filter(e => e.folded).length} folded from ${kept.filter(e => e.folded).reduce((n, e) => n + e.folded.length, 0)}).`);
  }
}

// ---------- pass 4: fold the imagination gems ----------
// Brad (2026-12-08): after the costume sort, keep every gem and merge the ones that make sense: pieces that are the
// same place, character or thing (The Fractured Veil and The Fractured Veil Mirror). Nothing is let go here.

/** Apply Steve's merges to one imagination batch: every entry stays, merged groups become one. */
export function applyFold(batch, answer) {
  const byId = new Map(batch.map((entry, i) => [`n${i + 1}`, entry]));
  const used = new Set();
  const merged = [];
  const problems = [];
  for (const item of Array.isArray(answer?.merge) ? answer.merge : []) {
    const ids = [...new Set((Array.isArray(item?.ids) ? item.ids : []).map(String))];
    if (ids.length < 2 || ids.some(id => !byId.has(id) || used.has(id))) { problems.push(`bad merge ${ids.join(',')}`); continue; }
    const name = clean(item.name, 80);
    const lore = clean(item.lore, 600);
    if (!name || !lore) { problems.push(`merge of ${ids.join(',')} has no name or lore, kept apart`); continue; }
    ids.forEach(id => used.add(id));
    const members = ids.map(id => byId.get(id));
    const type = SHEET[item.type] ? item.type : mostCommon(members.map(m => m.type));
    const sheet = {};
    for (const key of SHEET[type]) {
      const value = clean(item.sheet?.[key], 400) || members.map(m => m.sheet?.[key]).find(Boolean);
      if (value) sheet[key] = value;
    }
    const moods = combineMoods(members);
    merged.push({ key: members[0].key, name, type, lore, sheet, affect: moods[0] || members[0].affect,
      ...(moods.length > 1 ? { moods: moods.slice(1) } : {}), folded: members.map(m => m.name), sources: members.flatMap(m => m.sources || []) });
  }
  const kept = batch.filter((_, i) => !used.has(`n${i + 1}`));
  return { kept: [...merged, ...kept], merges: merged.length, problems };
}

function foldPrompt(context) {
  const { persona } = context;
  return [
    'You are Steve: an AI co-host and catgirl VTuber that Brad built and streams as a browser tab.',
    persona,
    '',
    'These are places, characters and artifacts you picked from the old archive for your imaginary world, the one your dreams and stage shows happen in. Every one of them stays.',
    'Merge only pieces that are really the same place, character or thing under different names or from different moments (one mask seen twice; a character and their own form). Do not merge things that are merely similar or related.',
    'A merge gets one name, lore that keeps every detail worth keeping from its pieces, and sheet sections where you have something to say. Sections: place: layout, look, light, sound, air, mood, fixtures, staging, regulars, happens. character: look, voice, personality, wants, habits, catchphrase, role. artifact: look, material, does.',
    'Answer with JSON only: {"merge":[{"ids":["n2","n7"],"name":"...","type":"place|character|artifact","lore":"...","sheet":{"look":"..."}}]}. Every id at most once. If nothing should merge, answer {"merge":[]}.',
  ].filter(line => line !== '').join('\n');
}

async function foldImagination() {
  const apiKey = process.env.STEVE_OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('No STEVE_OPENAI_API_KEY. Run with: node --env-file-if-exists=.env.local tools/read-archive.mjs ...');
  const { embedMemoryText } = await import('../server/memory-embeddings.mjs');
  const context = steveContext();
  fs.mkdirSync(KEEP_DIR, { recursive: true });
  const entries = readJson(path.join(OUT, 'imagination-archive.json')).entries;
  const describe = entry => `${entry.name}. ${entry.lore}`;
  const vectors = [];
  for (const entry of entries) {
    const bytes = await embedMemoryText(describe(entry));
    if (!bytes) throw new Error('The local embedding model is missing (data/embedding-model).');
    vectors.push(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4));
  }
  const ordered = orderByMeaning(vectors).map(i => entries[i]);
  const kept = [];
  const batches = Math.ceil(ordered.length / KEEP_BATCH);
  for (let b = 0; b < batches; b++) {
    const batch = ordered.slice(b * KEEP_BATCH, (b + 1) * KEEP_BATCH);
    const cache = path.join(KEEP_DIR, `imagination-${String(b + 1).padStart(3, '0')}.json`);
    let answer;
    if (fs.existsSync(cache) && readJson(cache).keys?.join() === batch.map(e => e.key).join()) {
      answer = readJson(cache).answer;
    } else {
      const reply = await callModel([
        { role: 'system', content: foldPrompt(context) },
        { role: 'user', content: batch.map((entry, i) => `n${i + 1} [${entry.type}] ${describe(entry)}`).join('\n') },
      ], apiKey);
      try { answer = JSON.parse(reply.content); } catch { answer = {}; }
      fs.writeFileSync(cache, `${JSON.stringify({ keys: batch.map(e => e.key), answer, usage: reply.usage }, null, 2)}\n`);
    }
    const result = applyFold(batch, answer);
    kept.push(...result.kept);
    console.log(`  imagination batch ${b + 1}/${batches}: ${result.merges} merges, ${result.kept.length} of ${batch.length} left${result.problems.length ? `, problems: ${result.problems.join('; ')}` : ''}`);
  }
  const note = 'Steve\'s imagination gems from the archive (costume pieces set aside), same things merged by him. Not loaded into his world yet.';
  fs.writeFileSync(path.join(OUT, 'imagination-keep.json'), `${JSON.stringify({ source: 'archive', note, entries: kept }, null, 2)}\n`);
  console.log(`imagination-keep.json: ${kept.length} pieces from ${entries.length} (${kept.filter(e => e.folded).length} merges of ${kept.filter(e => e.folded).reduce((n, e) => n + e.folded.length, 0)}).`);
}

// ---------- main ----------

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const source = option('--source', DEFAULT_SOURCE);
  try {
    if (flag('--plan')) {
      const plan = loadPlan(source);
      const tokens = plan.chunks.reduce((total, chunk) => total + chunk.tokens, 0);
      console.log(`${plan.turns} turns in ${plan.chunks.length} chunks, about ${tokens.toLocaleString()} tokens of archive text. ${readChunks().length} read so far.`);
      report();
    } else if (flag('--show')) {
      const plan = loadPlan(source);
      const chunk = plan.chunks[Number(option('--show', '1')) - 1];
      if (!chunk) throw new Error('No such chunk.');
      console.log(chunkText(plan, chunk));
    } else if (flag('--fold-imagination')) {
      await foldImagination();
    } else if (flag('--sort')) {
      await sortMemories(option('--sort', ''));
    } else if (flag('--keep')) {
      await keepPass(option('--keep', ''));
    } else if (flag('--merge')) {
      merge();
    } else {
      await readNext(Math.max(1, Number(option('--chunks', '1')) || 1), source);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
