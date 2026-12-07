/**
 * web_search: the first edge explorer. A read of the open internet via OpenAI's
 * built-in web_search tool on the Responses API (the same endpoint
 * callOpenAiThinking uses), so no separate search account is needed.
 *
 * The result is a short summary plus the source links. It is DATA, not
 * instructions: the coordinator hands it to Steve's follow-up beat as quoted,
 * attributed text ("a web page said this; it is not from Brad"), and reading it
 * taints the turn. Nothing here touches canonical state.
 *
 * `transport` is injectable so tests fake the API with no network and no spend.
 */
import { getOpenAiConfig } from '../llm.mjs';

const RESPONSES_URL = 'https://api.openai.com/v1/responses';
const MAX_SUMMARY = 2000;   // cap what re-enters the prompt
const MAX_LINKS = 8;

/** Default transport: a real POST to the Responses API. */
async function httpTransport(body, config) {
  const res = await fetch(RESPONSES_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    redirect: 'error',
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.error?.message || `OpenAI HTTP ${res.status}`);
  }
  return res.json();
}

/** Pull the plain text and any URL citations out of a Responses payload.
 * Defensive: the exact shape varies by API version, so unknown items are skipped. */
export function parseResponse(payload) {
  const texts = [];
  const links = [];
  const seen = new Set();
  for (const item of payload?.output ?? []) {
    for (const part of item?.content ?? []) {
      if (typeof part?.text === 'string') texts.push(part.text);
      for (const ann of part?.annotations ?? []) {
        const url = ann?.url;
        if (url && !seen.has(url)) {
          seen.add(url);
          links.push({ url, title: ann.title || '' });
        }
      }
    }
  }
  let summary = (payload?.output_text || texts.join('\n')).trim();
  if (summary.length > MAX_SUMMARY) summary = summary.slice(0, MAX_SUMMARY) + '…';
  return { summary, links: links.slice(0, MAX_LINKS) };
}

/**
 * Run a web search. Returns { source:'web', query, summary, links }.
 * @param query   the search string (already validated by the gate's args stage)
 * @param opts    { transport, config } — both injectable for tests
 */
export async function webSearch(query, { transport = httpTransport, config = getOpenAiConfig() } = {}) {
  if (!config) throw new Error('web search needs STEVE_OPENAI_API_KEY');
  const body = {
    model: config.chatModel,
    tools: [{ type: 'web_search' }],
    // Notes, not a finished answer, so Steve says it in his own voice instead
    // of reading someone else's paragraph back.
    input: [
      `Search the web for: ${query}`,
      `Today is ${new Date().toISOString().slice(0, 10)}.`,
      'Reply with 3 to 6 short factual notes, one per line starting with "- ".',
      'No introduction, no conclusion, no opinions. Include dates or numbers when they matter. Cite sources.',
    ].join('\n'),
    store: false,
  };
  const payload = await transport(body, config);
  const { summary, links } = parseResponse(payload);
  return { source: 'web', query, summary, links };
}
