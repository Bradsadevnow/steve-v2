import { randomUUID } from 'node:crypto';
import { scheduleCues } from './reactions.mjs';
import { sentenceStartsMs } from './voice-stream.mjs';

export function createStagePerformance({ getStages, publish, onPlayback, voiceStage = () => null }) {
  const receipts = [];
  let active = null;

  function snapshot() {
    return { stageReady: getStages().length > 0, activeId: active?.id ?? null, receipts };
  }

  function notify() {
    publish({ type: 'performance_state', ...snapshot() });
  }

  function send(stages, event) {
    const message = JSON.stringify(event);
    for (const stage of stages) if (stage.readyState === 1) stage.send(message);
  }

  function finish() {
    clearTimeout(active.timer);
    active = null;
  }

  function recordPlayback(performance) {
    if (!performance.trace) return;
    const { receipt, trace, firstPlayedMs } = performance;
    const finished = receipt.cues.every(cue => !['queued', 'playing'].includes(cue.status));
    onPlayback?.(trace, { id: receipt.id, status: receipt.reason ? 'stopped' : finished ? 'completed' : 'accepted', reason: receipt.reason,
      firstPlayedMs, cues: receipt.cues });
  }

  function stop(reason = 'Stopped by operator', publishState = true) {
    if (!active) return;
    for (const cue of active.receipt.cues) {
      if (cue.status === 'playing') cue.status = 'interrupted';
      else if (cue.status === 'queued') cue.status = 'skipped';
    }
    active.receipt.reason = reason;
    recordPlayback(active);
    send(active.stages, { type: 'performance_stop', id: active.id });
    finish();
    if (publishState) notify();
  }

  /**
   * Plays a sequence of cues. Cues that name a sentence land on it: give the reply `text` (or estimated
   * `sentenceStartsMs`), and `voice: true` when the stage will hear that reply through Steve's streamed voice.
   * The stage then starts each sentence's cues as it hears the sentence; otherwise it uses the estimates.
   */
  function play(requested, trace = null, { text, voice = false, sentenceStartsMs: estimated } = {}) {
    const starts = estimated ?? (text ? sentenceStartsMs(text) : []);
    const anchored = starts.length > 0 && requested.some(cue => cue.sentence !== undefined);
    const mapAnchor = list => list.map(({ sentence, actor: _actor, ...cue }) =>
      anchored && sentence !== undefined ? { ...cue, sentence: Math.min(sentence, starts.length) } : cue);
    const steveReq = requested.filter(c => !c.actor || c.actor === 'steve');
    const guestReq = requested.filter(c => c.actor === 'guest');
    // Schedule each actor independently so Steve and Guest never block each other's body-part lanes.
    const steveCues = steveReq.length ? scheduleCues(mapAnchor(steveReq)).map(c => ({ ...c, actor: 'steve' })) : [];
    const guestCues = guestReq.length ? scheduleCues(mapAnchor(guestReq)).map(c => ({ ...c, actor: 'guest' })) : [];
    const cues = [...steveCues, ...guestCues];
    const stages = getStages();
    if (!stages.length) throw new Error('Open Steve’s stage to test cues.');
    stop('Replaced by another performance', false);

    const id = randomUUID();
    const receipt = {
      id, timestamp: new Date().toISOString(),
      ...(anchored && { anchor: voice ? 'voice' : 'estimate' }),
      cues: cues.map(({ id, actor, index, label, band, lane, regions, startMs, durationMs, intensity, holdMs,
        requestedStartMs, timing, waitedFor, independent, holdTiming, sentence }) => ({
        id, ...(actor !== 'steve' && { actor }), index, label, band, lane, regions, startMs, durationMs, intensity, holdMs,
        ...(holdMs !== undefined && holdTiming && { enterMs: holdTiming.enterMs }),
        ...(sentence !== undefined && { sentence, sentenceAtMs: starts[sentence - 1] }),
        requestedStartMs, timing, waitedFor, independent: Boolean(independent), status: 'queued',
      })),
    };
    receipts.unshift(receipt);
    if (receipts.length > 8) receipts.pop();
    const duration = Math.max(...cues.map(cue => (cue.sentence ? starts[cue.sentence - 1] : 0) + cue.startMs + cue.durationMs));
    // A voiced reply can run well behind the word-count estimate while the voice is generated.
    const timer = setTimeout(() => stop('Stage did not confirm playback in time'), anchored ? duration * 2 + 10000 : duration + 2500);
    timer.unref();
    active = { id, receipt, stages, timer, reporter: stages[0], trace, startedAt: trace?.committedAt ?? performance.now(),
      sentAt: performance.now(), firstPlayedMs: null };
    recordPlayback(active);
    // Only the stage playing Steve's voice can hear his sentences. Every other stage times them by estimate.
    for (const stage of stages) {
      if (steveCues.length) {
        send([stage], { type: 'performance_play', id, cues: steveCues, ...(anchored && {
          anchor: voice && stage === voiceStage() ? 'voice' : 'estimate', turnId: trace?.id ?? null, sentenceStartsMs: starts,
        }) });
      }
      if (guestCues.length) {
        send([stage], { type: 'guest_performance', id: `${id}-guest`, cues: guestCues });
      }
    }
    notify();
    return id;
  }

  function report(stage, event) {
    if (!active || stage !== active.reporter || event.id !== active.id) return;
    const cue = active.receipt.cues.find(item => item.index === event.index);
    if (cue?.status === 'queued' && (event.status === 'playing' || event.status === 'skipped')) {
      cue.status = event.status;
      if (event.status === 'playing') {
        active.firstPlayedMs ??= Math.round(performance.now() - active.startedAt);
        // When the stage actually started this move, from the moment the performance was sent.
        cue.playedAtMs = Math.round(performance.now() - active.sentAt);
      }
    } else if (cue?.status === 'playing' && event.status === 'played') {
      cue.status = event.status;
    } else {
      return;
    }
    recordPlayback(active);
    if (active.receipt.cues.every(item => !['queued', 'playing'].includes(item.status))) finish();
    notify();
  }

  function disconnect(stage) {
    if (stage === active?.reporter) stop('Reporting stage disconnected');
    else notify();
  }

  return { get active() { return active !== null; }, notify, play, stop, report, disconnect };
}
