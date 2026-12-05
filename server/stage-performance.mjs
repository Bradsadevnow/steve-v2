import { randomUUID } from 'node:crypto';
import { scheduleCues } from './reactions.mjs';

export function createStagePerformance({ getStages, publish, onPlayback }) {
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

  function play(requested, trace = null) {
    const cues = scheduleCues(requested);
    const stages = getStages();
    if (!stages.length) throw new Error('Open Steve’s stage to test cues.');
    stop('Replaced by another performance', false);

    const id = randomUUID();
    const receipt = {
      id, timestamp: new Date().toISOString(),
      cues: cues.map(({ id, index, label, band, lane, regions, startMs, durationMs, intensity, holdMs,
        requestedStartMs, timing, waitedFor, independent, holdTiming }) => ({
        id, index, label, band, lane, regions, startMs, durationMs, intensity, holdMs,
        ...(holdMs !== undefined && holdTiming && { enterMs: holdTiming.enterMs }),
        requestedStartMs, timing, waitedFor, independent: Boolean(independent), status: 'queued',
      })),
    };
    receipts.unshift(receipt);
    if (receipts.length > 8) receipts.pop();
    const duration = Math.max(...cues.map(cue => cue.startMs + cue.durationMs));
    const timer = setTimeout(() => stop('Stage did not confirm playback in time'), duration + 2500);
    timer.unref();
    active = { id, receipt, stages, timer, reporter: stages[0], trace, startedAt: trace?.committedAt ?? performance.now(),
      sentAt: performance.now(), firstPlayedMs: null };
    recordPlayback(active);
    send(stages, { type: 'performance_play', id, cues });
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
