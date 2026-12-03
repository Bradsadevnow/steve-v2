// Shared by the browser and the model client. Network chunks need not align
// with UTF-8 characters, SSE lines, or events.
export async function* readSseEvents(body) {
  if (!body) throw new Error('The server returned an empty stream.');
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let data = [];
  let event = 'message';
  let finished = false;

  function line(text) {
    if (text === '') {
      const result = data.length ? { event, data: data.join('\n') } : null;
      data = [];
      event = 'message';
      return result;
    }
    if (text.startsWith(':')) return null;
    const colon = text.indexOf(':');
    const field = colon < 0 ? text : text.slice(0, colon);
    let value = colon < 0 ? '' : text.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') data.push(value);
    if (field === 'event') event = value;
    return null;
  }

  try {
    while (!finished) {
      const chunk = await reader.read();
      finished = chunk.done;
      buffer += decoder.decode(chunk.value, { stream: !finished });
      let end;
      while ((end = buffer.search(/[\r\n]/)) !== -1) {
        // A CRLF may straddle chunks. Wait rather than dispatch a false blank line.
        if (!finished && buffer[end] === '\r' && end === buffer.length - 1) break;
        const width = buffer[end] === '\r' && buffer[end + 1] === '\n' ? 2 : 1;
        const result = line(buffer.slice(0, end));
        buffer = buffer.slice(end + width);
        if (result) yield result;
      }
    }
    if (buffer) line(buffer);
    const final = line('');
    if (final) yield final;
  } finally {
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
