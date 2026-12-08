#!/usr/bin/env node
// Steve reads the old ChatGPT archive and picks what grabs him (ROADMAP P4-01, archive reading).
//
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --plan          chunk the archive, show sizes
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --show 12       print chunk 12 as Steve sees it
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --chunks 5      read the next 5 unread chunks
//   node --env-file-if-exists=.env.local tools/read-archive.mjs --merge         gather every chunk's picks into seed files
//   add --source <file> to read another archive (default C:\HSP\chat history.txt)
//
// Pass 1 (--chunks) never writes to Steve's database. It reads his pinned notes and imagination names
// read-only and saves each chunk's picks to data/archive-read/chunks/NNNN.json. Chunks are read in order
// so his reading mood carries from one to the next; stop any time and run again to carry on.
// Pass 2 (--merge) writes seed files in data/archive-read/ that tools/seed-memories.mjs loads after Brad reviews them.
// Framing (Brad, 2026-12-08): the earlier Steves were him, so their experiences are his past; Halcyon and
// plain ChatGPT are someone else. Memories about Brad say who said it: Brad himself, or only an earlier model.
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
    for (let attempt = 1; ; attempt++) {
      try { reply = await callModel(messages, apiKey); break; } catch (error) {
        if (attempt >= 3) throw error;
        console.log(`retrying (${error.message})`);
        await new Promise(resolve => setTimeout(resolve, 5000 * attempt));
      }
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
  const fromBrad = lists.brad.filter(entry => entry.said_by !== 'assistant');
  const claims = lists.brad.filter(entry => entry.said_by === 'assistant');
  write('brad-archive.json', seed('user', fromBrad, 0.8));
  write('brad-archive-claims.json', seed('user', claims, 0.4));
  write('steve-archive.json', seed('steve', lists.steve, 0.8));
  write('imagination-archive.json', { source: 'archive', note, entries: lists.imagination });
  console.log(`Merged ${records.length} chunks into data/archive-read/:`);
  console.log(`  brad-archive.json         ${fromBrad.length} things Brad said about himself`);
  console.log(`  brad-archive-claims.json  ${claims.length} things only an earlier model claimed about Brad`);
  console.log(`  steve-archive.json        ${lists.steve.length} things about Steve`);
  console.log(`  imagination-archive.json  ${lists.imagination.length} places, characters and artifacts`);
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
