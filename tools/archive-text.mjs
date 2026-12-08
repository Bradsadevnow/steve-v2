// Turns the old ChatGPT archive (C:\HSP\chat history.txt) into chunks Steve can read.
// Pure text helpers, no I/O: used by tools/read-archive.mjs and its tests.
//
// The archive is plain text: a line that is exactly "user" or "ChatGPT" starts a turn.
// Code is about 30% of it, so long code blocks are shrunk, keeping what tends to be funny:
// comments, docstrings, def/class/function names, log and print lines, and strings with real words in them.

export const CHARS_PER_TOKEN = 4;
const ROLE_LINES = { user: 'Brad', ChatGPT: 'Assistant' };
const SMALL_BLOCK = 8; // code blocks this short stay whole
const BLOCK_KEEP_MAX = 40; // at most this many kept lines per block
const FENCE = /^\s*```/;
const COMMENT = /^\s*(#|\/\/|\/\*|\*|--\s|<!--|"""|''')/;
const NAMED = /^\s*(async\s+)?(def|class|function|export|interface|struct|fn|func)\b|^\s*(const|let|var)\s+\w+\s*=\s*(async\s*)?(\(|function)/;
const TALKY = /\b(print|console\.(log|warn|error|info)|log(ger)?\.(info|warn|warning|error|debug)|logging\.\w+|say|speak|raise|throw)\b/;
const STRING = /(["'`])((?:\\.|(?!\1).){6,}?)\1/g;
const EMOJI = /\p{Extended_Pictographic}/u;
const TRACE_FILE = /^\s*File ".*", line \d+/;

/** True when a string literal carries words or emoji rather than plumbing. */
function wordyString(line) {
  if (EMOJI.test(line)) return true;
  for (const match of line.matchAll(STRING)) {
    const body = match[2];
    if (/[a-z]{2,}(\s+\S+){2,}/i.test(body) && !/^[\w./\\:-]+$/.test(body)) return true;
  }
  return false;
}

/** Whether a code line is worth keeping. Inside a docstring every line is kept. */
export function keepCodeLine(line) {
  return COMMENT.test(line) || NAMED.test(line) || TALKY.test(line) || wordyString(line);
}

/** Shrink one code block (its lines, fences excluded). */
export function compressCode(lines) {
  if (lines.length <= SMALL_BLOCK) return lines;
  const out = [];
  let dropped = 0;
  let inDoc = null;
  let kept = 0;
  const flush = () => { if (dropped) out.push(`[… ${dropped} line${dropped === 1 ? '' : 's'}]`); dropped = 0; };
  for (const line of lines) {
    const quotes = line.match(/"""|'''/g)?.length || 0;
    const keep = inDoc || keepCodeLine(line);
    if (quotes % 2 === 1) inDoc = inDoc ? null : true;
    if (keep && line.trim() && kept < BLOCK_KEEP_MAX) { flush(); out.push(line); kept++; } else if (line.trim()) dropped++;
  }
  flush();
  return out;
}

/** Collapse Python tracebacks to their first and last frames. */
export function compressTracebacks(lines) {
  const out = [];
  for (let i = 0; i < lines.length;) {
    if (!TRACE_FILE.test(lines[i])) { out.push(lines[i++]); continue; }
    const start = i;
    while (i < lines.length && (TRACE_FILE.test(lines[i]) || /^\s{4,}\S/.test(lines[i]) || /^\s*[~^]+\s*$/.test(lines[i]) || !lines[i].trim())) i++;
    const run = lines.slice(start, i);
    const frames = run.map((line, k) => (TRACE_FILE.test(line) ? k : -1)).filter(k => k >= 0);
    if (frames.length <= 2) { out.push(...run); continue; }
    const frame = k => run.slice(k, k + 2).filter(line => !/^\s*[~^]+\s*$/.test(line));
    out.push(...frame(frames[0]), `[… ${frames.length - 2} more traceback frames]`, ...frame(frames.at(-1)));
  }
  return out;
}

/** Shrink a turn's text: code blocks and tracebacks. */
export function compressTurn(text) {
  const lines = text.split('\n');
  const out = [];
  let code = null;
  for (const line of lines) {
    if (FENCE.test(line)) {
      if (code) { out.push(...compressCode(code), line); code = null; } else { out.push(line); code = []; }
      continue;
    }
    if (code) code.push(line); else out.push(line);
  }
  if (code) out.push(...compressCode(code));
  return compressTracebacks(out).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Split the archive into turns: { line (1-based, the role line), speaker, text }. */
export function parseTurns(source, { fromLine = 1 } = {}) {
  const lines = source.split(/\r?\n/);
  const turns = [];
  let current = null;
  const close = () => { if (current) { current.text = current.text.join('\n').trim(); if (current.text) turns.push(current); } };
  for (let i = Math.max(0, fromLine - 1); i < lines.length; i++) {
    const speaker = ROLE_LINES[lines[i]];
    if (speaker) { close(); current = { line: i + 1, endLine: i + 1, speaker, text: [] }; continue; }
    if (current) { current.text.push(lines[i]); current.endLine = i + 1; }
  }
  close();
  return turns;
}

export const renderTurn = turn => `[L${turn.line} ${turn.speaker}]\n${compressTurn(turn.text)}`;
export const estimateTokens = text => Math.ceil(text.length / CHARS_PER_TOKEN);

/** Group turns into chunks of about `targetTokens`, never splitting a turn (an oversized turn is cut in the middle). */
export function planChunks(turns, { targetTokens = 25_000 } = {}) {
  const limit = targetTokens * CHARS_PER_TOKEN;
  const chunks = [];
  let parts = [];
  let size = 0;
  let first = null;
  let last = null;
  const push = () => {
    if (!parts.length) return;
    chunks.push({ index: chunks.length + 1, startLine: first.line, endLine: last.endLine, turns: parts.length, text: parts.join('\n\n') });
    parts = []; size = 0;
  };
  for (const turn of turns) {
    let text = renderTurn(turn);
    if (text.length > limit) text = `${text.slice(0, limit * 0.45)}\n[… long message cut …]\n${text.slice(-limit * 0.45)}`;
    if (size && size + text.length > limit) push();
    if (!parts.length) first = turn;
    parts.push(text); size += text.length + 2; last = turn;
  }
  push();
  return chunks;
}
