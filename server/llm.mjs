import { getLlmConfig, saveLlmConfig } from './memory.mjs';
import { readSseEvents } from '../public/js/sse.js';

function buildHeaders(apiKey) {
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

export async function fetchUnslothModels(overrideCfg = null) {
  const cfg = overrideCfg ? { ...getLlmConfig(), ...overrideCfg } : getLlmConfig();
  const url = `${cfg.baseUrl}/models`;
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(cfg.apiKey),
    signal: AbortSignal.timeout(5000),
  });

  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    const errMsg = json?.error?.message || `HTTP ${res.status}`;
    return { ok: false, status: res.status, error: errMsg, models: [] };
  }

  const models = Array.isArray(json.data) ? json.data.map((m) => m.id).filter(Boolean) : [];
  if (!cfg.model && models.length > 0) {
    saveLlmConfig({ model: models[0] });
  }
  return { ok: true, status: res.status, models };
}

export async function resolveActiveModel() {
  const cfg = getLlmConfig();
  if (cfg.model) return cfg.model;
  const check = await fetchUnslothModels(cfg);
  if (check.ok && check.models.length > 0) {
    return check.models[0];
  }
  throw new Error(check.error || 'No model configured or detected on Unsloth endpoint.');
}

export function stripModelWrapper(rawText) {
  let cleaned = String(rawText || '').trim();
  // Strip closed or unclosed reasoning blocks from thinking-tuned Gemma/Qwen variants
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  cleaned = cleaned.replace(/<think>[\s\S]*$/gi, '').trim();
  // Strip ONLY outer markdown fences (never inner fences inside a JSON response string)
  const closedOuter = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (closedOuter) {
    cleaned = closedOuter[1].trim();
  } else {
    const openOuter = cleaned.match(/^```(?:json)?\s*/i);
    if (openOuter) {
      cleaned = cleaned.slice(openOuter[0].length).replace(/```\s*$/i, '').trim();
    }
  }
  return cleaned;
}

function unescapePartialJsonString(rawInner) {
  // Drop a lone trailing backslash left by mid-escape truncation
  const safe = rawInner.endsWith('\\') ? rawInner.slice(0, -1) : rawInner;
  try {
    return JSON.parse(`"${safe}"`);
  } catch {
    return safe
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
}

function extractJsonStringField(text, fieldName, allowUnclosed = false) {
  const re = new RegExp(`"${fieldName}"\\s*:\\s*"`);
  const m = re.exec(text);
  if (!m) return null;
  let i = m.index + m[0].length;
  let rawInner = '';
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      if (i + 1 >= text.length) break;
      rawInner += ch + text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '"') {
      return unescapePartialJsonString(rawInner);
    }
    rawInner += ch;
    i += 1;
  }
  if (allowUnclosed && rawInner.trim()) {
    return unescapePartialJsonString(rawInner);
  }
  return null;
}

function salvageTruncatedJson(cleaned) {
  const response =
    extractJsonStringField(cleaned, 'response', true) ??
    extractJsonStringField(cleaned, 'reply', true);
  if (!response || !response.trim()) return null;

  const salvaged = { response: response.trim() };
  const pose = extractJsonStringField(cleaned, 'pose', false);
  if (pose) salvaged.pose = pose;

  const affectMatch = cleaned.match(/"affect_shift"\s*:\s*(\{[^}]*\})/);
  if (affectMatch) {
    try {
      salvaged.affect_shift = JSON.parse(affectMatch[1]);
    } catch {
      // Ignore partial affect object
    }
  }
  return salvaged;
}

function looksLikeJsonEnvelope(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('{') && /"(response|reply|text|pose|affect_shift|memory_nominations)"\s*:/.test(trimmed)) {
    return true;
  }
  return trimmed.startsWith('{') && trimmed.includes('"');
}

export function extractJsonProposal(rawText) {
  const rawTrimmed = String(rawText || '').trim();
  // Try parsing the untouched text first so valid envelopes with code/tags inside never get mangled
  try {
    const parsedDirect = JSON.parse(rawTrimmed);
    if (parsedDirect && typeof parsedDirect === 'object' && !Array.isArray(parsedDirect)) {
      return { ok: true, parsed: parsedDirect, extractedBy: 'direct_raw' };
    }
  } catch {
    // Continue to wrapper-stripped extraction
  }

  const cleaned = stripModelWrapper(rawText);
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, parsed, extractedBy: 'direct' };
    }
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return {
            ok: true,
            parsed,
            extractedBy: 'brace_slice',
          };
        }
      } catch {
        // Fall through to truncated salvage
      }
    }
    const salvaged = salvageTruncatedJson(cleaned);
    if (salvaged) {
      return { ok: true, parsed: salvaged, extractedBy: 'truncated_salvage' };
    }
    const malformedEnvelope = looksLikeJsonEnvelope(cleaned);
    return {
      ok: false,
      parsed: null,
      malformedEnvelope,
      fallbackText: malformedEnvelope ? '' : cleaned,
    };
  }
  return {
    ok: false,
    parsed: null,
    malformedEnvelope: looksLikeJsonEnvelope(cleaned),
    fallbackText: looksLikeJsonEnvelope(cleaned) ? '' : cleaned,
  };
}

export async function callUnslothChat({ messages, temperature, maxTokens, timeoutMs = 45000, enableThinking, onDelta, signal }) {
  const cfg = getLlmConfig();
  const model = await resolveActiveModel();
  const url = `${cfg.baseUrl}/chat/completions`;

  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(cfg.apiKey),
    body: JSON.stringify({
      model,
      messages,
      temperature: temperature ?? cfg.temperature ?? 0.7,
      ...(maxTokens === null ? {} : { max_tokens: maxTokens ?? cfg.maxTokens ?? 1536 }),
      stream: typeof onDelta === 'function',
      ...(typeof onDelta === 'function' ? { stream_options: { include_usage: true } } : {}),
      ...(typeof enableThinking === 'boolean' ? { enable_thinking: enableThinking } : {}),
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
  });

  if (res.ok && res.headers.get('content-type')?.includes('text/event-stream')) {
    let content = '';
    let reasoning = '';
    let usage = {};
    let finishReason = null;
    let done = false;
    for await (const event of readSseEvents(res.body)) {
      if (event.data === '[DONE]') { done = true; break; }
      const chunk = JSON.parse(event.data);
      if (chunk.error) throw new Error(chunk.error.message || String(chunk.error));
      const choice = chunk.choices?.[0];
      const delta = choice?.delta || {};
      const contentDelta = typeof delta.content === 'string' ? delta.content : '';
      const reasoningDelta = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : '';
      content += contentDelta;
      reasoning += reasoningDelta;
      if (chunk.usage) usage = chunk.usage;
      if (choice?.finish_reason) finishReason = choice.finish_reason;
      if (contentDelta || reasoningDelta) onDelta?.({ contentDelta, reasoningDelta });
    }
    if (!done && !finishReason) throw new Error('Gemma’s stream ended before the reply finished.');
    return { model, content, reasoning, usage, finishReason };
  }

  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Invalid response from Unsloth (${res.status}): ${text.slice(0, 200)}`);
  }

  if (!res.ok) {
    throw new Error(json?.error?.message || `Unsloth HTTP ${res.status}`);
  }

  const content = json?.choices?.[0]?.message?.content ?? '';
  const reasoning = json?.choices?.[0]?.message?.reasoning_content ?? '';
  const usage = json?.usage || {};
  if (onDelta) onDelta({ contentDelta: content, reasoningDelta: reasoning });
  return { model, content, reasoning, usage, finishReason: json?.choices?.[0]?.finish_reason ?? null };
}
