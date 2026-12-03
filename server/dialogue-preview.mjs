// Read only a top-level dialogue string from an unfinished JSON envelope.
// Never publish the raw envelope or treat a partial pose as a stage command.
function readString(text, start) {
  let value = '';
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') return { value, end: i + 1, complete: true };
    if (ch !== '\\') {
      if (ch.charCodeAt(0) < 32) return null;
      value += ch;
      continue;
    }
    const escaped = text[++i];
    if (escaped === undefined) break;
    if (escaped === 'u') {
      const hex = text.slice(i + 1, i + 5);
      if (hex.length < 4) break;
      if (!/^[0-9a-f]{4}$/i.test(hex)) return null;
      value += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else {
      const escapes = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
      if (!(escaped in escapes)) return null;
      value += escapes[escaped];
    }
  }
  // Don't briefly render half of a Unicode surrogate pair.
  if (/[\uD800-\uDBFF]$/.test(value)) value = value.slice(0, -1);
  return { value, end: text.length, complete: false };
}

export function extractDialoguePreview(raw) {
  let text = String(raw || '').trimStart();
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trimStart();
  if (/<think>/i.test(text)) return '';
  text = text.replace(/^```(?:json)?\s*/i, '');
  // Wait for the JSON object. Preamble and plain prose stay out of the preview.
  if (!text.startsWith('{')) return '';
  let depth = 1;
  for (let i = 1; i < text.length && depth > 0; i++) {
    const ch = text[i];
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') depth--;
    else if (ch === '"') {
      const token = readString(text, i);
      if (!token || !token.complete) return '';
      let next = token.end;
      while (/\s/.test(text[next] || '') && next < text.length) next++;
      if (depth === 1 && ['response', 'reply', 'text'].includes(token.value) && text[next] === ':') {
        next++;
        while (/\s/.test(text[next] || '') && next < text.length) next++;
        if (text[next] !== '"') return '';
        return readString(text, next)?.value || '';
      }
      i = token.end - 1;
    }
  }
  return '';
}
