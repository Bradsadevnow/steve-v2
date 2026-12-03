import { getLlmConfig, saveLlmConfig } from './memory.mjs';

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
  // Strip closed markdown json fences, or an unclosed opening fence if truncated mid-stream
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  } else {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  }
  return cleaned;
}

function extractJsonStringField(text, fieldName) {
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
      try {
        return JSON.parse(`"${rawInner}"`);
      } catch {
        return rawInner.replace(/\\n/g, '\n').replace(/\\"/g, '"');
      }
    }
    rawInner += ch;
    i += 1;
  }
  return null;
}

function salvageTruncatedJson(cleaned) {
  const response = extractJsonStringField(cleaned, 'response') ?? extractJsonStringField(cleaned, 'reply');
  if (!response) return null;

  const salvaged = { response };
  const pose = extractJsonStringField(cleaned, 'pose');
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

export function extractJsonProposal(rawText) {
  const cleaned = stripModelWrapper(rawText);
  try {
    return { ok: true, parsed: JSON.parse(cleaned), extractedBy: 'direct' };
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return {
          ok: true,
          parsed: JSON.parse(cleaned.slice(start, end + 1)),
          extractedBy: 'brace_slice',
        };
      } catch {
        // Fall through to truncated salvage
      }
    }
    const salvaged = salvageTruncatedJson(cleaned);
    if (salvaged) {
      return { ok: true, parsed: salvaged, extractedBy: 'truncated_salvage' };
    }
    return { ok: false, parsed: null, fallbackText: cleaned };
  }
}

export async function callUnslothChat({ messages, temperature, maxTokens, timeoutMs = 45000 }) {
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
      max_tokens: maxTokens ?? cfg.maxTokens ?? 1536,
      stream: false,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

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
  const usage = json?.usage || {};
  return { model, content, usage };
}
