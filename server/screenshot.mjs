// A screenshot Brad shares with a message: checked here, sent to the model with that one reply, never stored.
// Only text stays behind: his turn is saved with SHOT_MARKER, and Steve's reply says what he saw.

export const SHOT_MARKER = '📸 (shared a screenshot)';
// A 1280×720 JPEG is about 150 KB; this leaves room for a busy PNG without letting a request balloon.
export const MAX_SHOT_CHARS = 3_500_000;
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/u;

/** The screenshot from a chat request, or null. Throws a plain message when it is something else. */
export function readShot(raw) {
  if (raw == null) return null;
  const data = typeof raw === 'string' ? raw : raw?.data;
  if (typeof data !== 'string' || !DATA_URL.test(data)) throw new Error('That screenshot is not an image Steve can look at.');
  if (data.length > MAX_SHOT_CHARS) throw new Error('That screenshot is too big. Try a smaller one.');
  const width = Math.round(Number(raw?.width)) || null;
  const height = Math.round(Number(raw?.height)) || null;
  return { data, width, height };
}

/**
 * What a high-detail screenshot costs on gpt-5.6-terra: 1.2 tokens per 32px patch. Measured against the API on
 * 2026-12-10: 800×514 → 510, 1280×720 → 1,104, 1920×1080 → 2,448 (the older 512px-tile rule doesn't fit them).
 */
export function shotTokens(width, height) {
  if (!width || !height) return null;
  return Math.round(Math.ceil(width / 32) * Math.ceil(height / 32) * 1.2);
}

/** What Brad's turn is saved as: his words with the marker, or the marker alone when the picture was the message. */
export function shotTurnText(text) {
  const words = String(text || '').trim();
  return words ? `${SHOT_MARKER} ${words}` : SHOT_MARKER;
}

/**
 * The messages for the reply call, with the screenshot riding on Brad's latest message. The Responses API
 * (Thinking on) and Chat Completions name their parts differently. Without OpenAI, the local model can't see
 * images, so it is told so instead of guessing what's on screen.
 */
export function withShot(messages, shot, { openAi, responses = false, speaker = 'Brad' } = {}) {
  if (!shot) return messages;
  const at = messages.findLastIndex(message => message.role === 'user');
  if (at < 0) return messages;
  const text = String(messages[at].content || '');
  const content = !openAi
    ? `${text}\n[${speaker} shared a screenshot, but you can't see images right now. Say so if it matters; don't guess what's in it.]`
    : responses
      ? [{ type: 'input_text', text }, { type: 'input_image', image_url: shot.data, detail: 'high' }]
      : [{ type: 'text', text }, { type: 'image_url', image_url: { url: shot.data, detail: 'high' } }];
  return messages.map((message, index) => (index === at ? { ...message, content } : message));
}
