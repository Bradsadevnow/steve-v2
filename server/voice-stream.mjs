// Streams Steve's reply to the stage phrase by phrase while GPT is still writing it.
// Every phrase and audio chunk carries its turn ID and sequence number. Cancelling a turn stops
// generation here and playback on the stage. The record keeps what Steve generated apart from
// what the stage actually played.

export const SPEECH_TAGS = ['laughing', 'sigh', 'whisper', 'gasp', 'breath'];
const TAG = /\[([a-z][a-z ]{0,20})\]/giu;
const CLAUSE_MIN = 60;
const PHRASE_MAX = 160;
const SETTLE_GRACE_MS = 4000;

/** Text for the chat and captions: speech tags removed. */
export function stripSpeechTags(text) {
  return String(text || '').replace(TAG, '').replace(/[ \t]{2,}/gu, ' ').replace(/\s+([,.!?])/gu, '$1').trim();
}

/** Text for the voice: known tags kept (one per phrase), unknown bracket words dropped so they aren't read aloud. */
export function spokenWithTags(text) {
  let kept = 0;
  return String(text || '').replace(TAG, (match, name) => {
    const tag = name.toLowerCase().trim();
    return SPEECH_TAGS.includes(tag) && kept++ === 0 ? `[${tag}]` : '';
  }).replace(/\*/gu, '').replace(/[ \t]{2,}/gu, ' ').trim();
}

/** Delivery words for VoxCPM2, from Steve's appraisal. Sad has none: those words made her worse; tags carry it. */
const STYLES = {
  amused: 'amused, trying not to laugh', happy: 'happy and warm, bright', curious: 'curious and leaning in, bright',
  confused: 'puzzled, a little unsure', surprised: 'surprised and quick', nervous: 'nervous and quick, a little shaky',
  annoyed: 'flat and annoyed, clipped', excited: 'excited, can barely contain herself', sarcastic: 'dry and sarcastic, deadpan',
};
export function voiceStyle(reaction, intensity = 3) {
  const style = STYLES[reaction];
  if (!style) return '';
  return intensity <= 1 ? `relaxed, a little ${style.split(',')[0]}` : style;
}

/**
 * Splits newly arrived text into whole phrases. Returns the phrases and how far the text was consumed.
 * Breaks at sentence ends; at a comma, semicolon, or dash once a phrase is long enough; and on a space at PHRASE_MAX.
 * With `final`, whatever is left becomes the last phrase.
 */
export function takePhrases(text, from = 0, { final = false } = {}) {
  const phrases = [];
  let start = from;
  let index = from;
  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];
    const length = index + 1 - start;
    const ends = /[.!?…]/u.test(char) && (next === undefined ? final : /[\s"'”’)\]]/u.test(next));
    const clause = /[,;:—]/u.test(char) && next !== undefined && /\s/u.test(next) && length >= CLAUSE_MIN;
    const tooLong = length >= PHRASE_MAX && /\s/u.test(char);
    if (ends || clause || tooLong) {
      let end = index + 1;
      while (end < text.length && /["'”’)]/u.test(text[end])) end++;
      // A tag right after the break belongs to the phrase it follows: "…all week [laughing]".
      const trailing = /^\s*\[[a-z ]{1,20}\]/iu.exec(text.slice(end));
      if (trailing && SPEECH_TAGS.includes(trailing[0].replace(/[\s[\]]/gu, '').toLowerCase())) end += trailing[0].length;
      const phrase = text.slice(start, end).trim();
      if (stripSpeechTags(phrase)) phrases.push(phrase);
      start = end;
      index = end;
      continue;
    }
    index++;
  }
  if (final && start < text.length) {
    const rest = text.slice(start).trim();
    if (stripSpeechTags(rest)) phrases.push(rest);
    start = text.length;
  }
  return { phrases, consumed: start };
}

const SENTENCE_END = /[.!?…]["'”’)\]]*$/u;
/** Speech is estimated at this pace when the stage can't follow the real voice. */
export const MS_PER_WORD = 285;

/** Whether a phrase finishes its sentence, the way the voice splits a reply. */
export function endsSentence(phrase) {
  return SENTENCE_END.test(stripSpeechTags(phrase));
}

/**
 * When each sentence of a reply starts, estimated from the words before it. Sentences are counted the
 * same way the voice numbers its phrases, so a gesture anchored to sentence 3 meets the voice's sentence 3.
 */
export function sentenceStartsMs(text) {
  const starts = [];
  let words = 0;
  let open = true;
  for (const phrase of takePhrases(String(text || ''), 0, { final: true }).phrases) {
    if (open) starts.push(words * MS_PER_WORD);
    words += stripSpeechTags(phrase).split(/\s+/u).filter(Boolean).length;
    open = endsSentence(phrase);
  }
  return starts;
}

/**
 * One streaming voice per Steve turn.
 * - engine: { state, speak(text, {style, signal}) } yielding PCM buffers
 * - send(message): to the stage that owns audio; returns false when no stage is listening
 * - fallback(text): today's whole-clip voice, used only when nothing has been spoken yet
 * - record(turn, summary): saves the generated-versus-played record
 */
export function createVoiceStream({ engine, send, fallback, record, sampleRate = 48000, now = () => performance.now() }) {
  let active = null;
  // Kept by turn ID until recorded, so the stage's reports still land after a cancel.
  const sessions = new Map();

  function begin(turn, appraisal = {}) {
    active?.cancel('A new turn started.');
    if (engine.state !== 'ready') return null;
    const controller = new AbortController();
    const session = {
      turn, style: voiceStyle(appraisal.reaction, appraisal.intensity), startedAt: now(),
      phrases: [], consumed: 0, finished: false, outcome: null, firstAudioMs: null, spokeAny: false,
      queue: Promise.resolve(), settleTimer: null, recorded: false, fullText: '', sentence: 1,
    };

    const message = (type, extra = {}) => send({ type, turnId: turn.id, ...extra });

    async function speakPhrase(phrase) {
      if (session.outcome) return;
      phrase.status = 'generating';
      phrase.generationStartMs = Math.round(now() - session.startedAt);
      let index = 0;
      let samples = 0;
      try {
        for await (const pcm of engine.speak(phrase.text, { style: session.style, signal: controller.signal })) {
          if (session.outcome) return;
          session.firstAudioMs ??= Math.round(now() - session.startedAt);
          session.spokeAny = true;
          samples += pcm.length / 2;
          if (send({ type: 'voice_chunk', turnId: turn.id, seq: phrase.seq, sentence: phrase.sentence, index: index++, rate: sampleRate,
            pcm: pcm.toString('base64') }) === false) return stop('No stage is listening.');
        }
        phrase.status = 'generated';
        phrase.audioMs = Math.round(1000 * samples / sampleRate);
        message('voice_phrase_end', { seq: phrase.seq, chunks: index });
      } catch (error) {
        if (session.outcome) return;
        phrase.status = 'failed';
        phrase.error = error.message;
        if (!session.spokeAny) {
          // Nothing has been heard yet: hand the whole reply to the clip voice once it is complete.
          session.outcome = 'fallback';
          message('voice_end', { reason: 'fallback' });
          if (session.finished) fallback?.(session.fullText);
        } else {
          // Steve already started talking. Stop here rather than repeat himself in another voice.
          stop(`The voice engine failed mid-reply: ${error.message}`, 'engine_failed');
        }
      }
    }

    function enqueue(texts) {
      for (const text of texts) {
        // The sentence a phrase belongs to, so the stage can land gestures on it as it is heard.
        const phrase = { seq: session.phrases.length, sentence: session.sentence, text, status: 'queued' };
        if (endsSentence(text)) session.sentence++;
        session.phrases.push(phrase);
        session.queue = session.queue.then(() => speakPhrase(phrase));
      }
    }

    function stop(reason, outcome = 'cancelled') {
      if (session.outcome && session.outcome !== 'fallback') return;
      session.outcome = outcome;
      session.reason = reason;
      controller.abort();                    // stop generating
      message('voice_stop', { reason });     // stop playing, and refuse anything still in flight
      for (const phrase of session.phrases) {
        if (['queued', 'generating'].includes(phrase.status)) phrase.status = 'unspoken';
      }
      if (active === session) active = null;
      scheduleSettle(SETTLE_GRACE_MS);
    }

    function scheduleSettle(delayMs) {
      clearTimeout(session.settleTimer);
      session.settleTimer = setTimeout(settle, delayMs);
      session.settleTimer.unref?.();
    }

    function settle() {
      if (session.recorded) return;
      session.recorded = true;
      clearTimeout(session.settleTimer);
      for (const phrase of session.phrases) {
        // A generated phrase the stage never confirmed was not heard.
        if (phrase.status === 'generated') phrase.status = session.outcome ? 'unplayed' : 'unconfirmed';
      }
      const heard = session.phrases.filter(phrase => ['played', 'interrupted'].includes(phrase.status));
      record?.(turn, {
        engine: 'voxcpm2', style: session.style, outcome: session.outcome || 'complete', reason: session.reason || null,
        firstAudioMs: session.firstAudioMs,
        phrases: session.phrases.map(({ seq, text, status, audioMs, generationStartMs, error }) =>
          ({ seq, text, status, audioMs, generationStartMs, ...(error && { error }) })),
        generatedText: stripSpeechTags(session.phrases.filter(p => p.status !== 'unspoken' && p.status !== 'failed').map(p => p.text).join(' ')),
        playedText: stripSpeechTags(heard.map(p => p.text).join(' ')),
        interrupted: session.phrases.some(phrase => ['interrupted', 'unspoken'].includes(phrase.status)),
      });
      if (active === session) active = null;
      sessions.delete(turn.id);
    }

    session.push = text => {
      if (session.outcome || session.finished) return;
      const { phrases, consumed } = takePhrases(text, session.consumed);
      session.consumed = consumed;
      enqueue(phrases.map(spokenWithTags).filter(phrase => stripSpeechTags(phrase)));
    };
    session.finish = text => {
      if (session.finished) return;
      session.fullText = text;
      if (!session.outcome) {
        const { phrases } = takePhrases(text, session.consumed, { final: true });
        enqueue(phrases.map(spokenWithTags).filter(phrase => stripSpeechTags(phrase)));
      }
      session.finished = true;
      if (session.outcome === 'fallback') fallback?.(text);
      session.queue.then(() => {
        if (session.outcome) return;
        message('voice_end', { phrases: session.phrases.length });
        const remaining = session.phrases.filter(p => p.status === 'generated').reduce((sum, p) => sum + (p.audioMs || 0), 0);
        scheduleSettle(remaining + SETTLE_GRACE_MS);
      });
    };
    session.cancel = reason => stop(reason);
    session.played = ({ seq, complete }) => {
      const phrase = session.phrases[seq];
      if (!phrase) return;
      phrase.status = complete ? 'played' : 'interrupted';
      if (session.finished && !session.outcome && session.phrases.every(p => ['played', 'interrupted', 'failed'].includes(p.status))) settle();
    };
    session.settle = settle;
    active = session;
    sessions.set(turn.id, session);
    return session;
  }

  return {
    begin,
    get active() { return active; },
    cancel(reason) { active?.cancel(reason); },
    /** The stage reports a phrase it finished or cut off. */
    played(report) {
      sessions.get(report.turnId)?.played(report);
    },
  };
}
