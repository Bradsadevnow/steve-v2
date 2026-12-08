import assert from 'node:assert/strict';
import test from 'node:test';
import { CueTimeline } from '../public/js/cue-timeline.js';
import { SpeakingMotion } from '../public/js/speaking-motion.js';
import { AmbientMotion, AMBIENT_CYCLES, sampleCycle } from '../public/js/ambient-motion.js';
import { AffectPosture } from '../public/js/affect-posture.js';
import { createStagePerformance } from '../server/stage-performance.mjs';
import { cuesForReaction, governedCues, reactionCatalog, rehearsalGestureCatalog, scheduleCues } from '../server/reactions.mjs';
import { resolveModelPose } from '../server/poses.mjs';
import { sentenceStartsMs } from '../server/voice-stream.mjs';
import { gestureComparison, scoreGestureComparison } from '../scripts/gesture-comparison.mjs';

const request = (id, startMs = 0) => ({ id, startMs, intensity: 0.7 });

test('the listening beat adds a quiet lean without changing shoulder motion', () => {
  const idle = new AmbientMotion(0);
  const mood = { energy: 0, edge: 0 };
  const resting = structuredClone(idle.sample(820, mood, 1));
  const listening = idle.sample(820, mood, 1, 1);
  assert.ok(listening.spine[0] > resting.spine[0] + 1);
  assert.ok(listening.chest[0] > resting.chest[0] + 3);
  assert.deepEqual(listening.leftShoulder, resting.leftShoulder);
  assert.deepEqual(idle.sample(820, mood, 1, 0), resting);
});

test('rehearsal movements own individual tracks and respect composite face ownership', () => {
  assert.equal(rehearsalGestureCatalog('A').cues.length, 64);
  const independent = rehearsalGestureCatalog('B').cues;
  assert.equal(independent.length, 6);
  assert.ok(independent.every(cue => cue.regions.length === 1));
  assert.equal(rehearsalGestureCatalog('C').cues.length, 70);
  assert.equal(governedCues([{ id: 'brow_raise' }]).cues.length, 1);
  const allowed = new Set(independent.map(cue => cue.id));
  const proposed = governedCues([{ id: 'eyes_glance_left' }, { id: 'brow_raise', timing: 'together' }, { id: 'double_take' }], allowed);
  assert.equal(proposed.rejected.length, 1);
  const concurrent = scheduleCues(proposed.cues);
  assert.deepEqual(concurrent.map(cue => cue.startMs), [0, 0]);
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'independent', cues: concurrent }, 0);
  const frame = timeline.sample(250);
  assert.ok(frame.gaze.weight && frame.brows.weight);
  assert.equal(frame.face, null);
  assert.equal(frame.head, null);
  assert.equal(timeline.sample(900).brows, null);
  assert.deepEqual(scheduleCues([{ id: 'brow_raise' }, { id: 'brow_pop' }]).map(cue => cue.startMs), [0, 850]);
});

test('holds extend the plateau, preserve entry and exit, and drive the next beat', () => {
  const proposal = governedCues([{ id: 'brow_raise', holdMs: 2000 }, { id: 'head_shake', timing: 'then' }]);
  assert.deepEqual(proposal.rejected, []);
  const [brow, shake] = scheduleCues(proposal.cues);
  const { enterMs, exitMs } = brow.holdTiming;
  assert.equal(brow.durationMs, enterMs + 2000 + exitMs);
  assert.equal(shake.startMs, brow.durationMs);
  assert.equal(shake.durationMs, 920);
  assert.throws(() => scheduleCues([{ id: 'head_shake', holdMs: 1000 }]), /supported hold/);
  assert.throws(() => scheduleCues([{ id: 'brow_raise', holdMs: 2201 }]), /supported hold/);
  const [zeroHold] = scheduleCues([{ id: 'brow_raise', holdMs: 0 }]);
  assert.equal(zeroHold.tracks.brows.beats.length, 3);

  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'held', cues: [brow, shake] }, 0);
  assert.equal(timeline.sample(enterMs).brows.weight, brow.intensity);
  assert.equal(timeline.sample(enterMs + 1999).brows.weight, brow.intensity);
  assert.ok(timeline.sample(enterMs + 2000 + exitMs / 2).brows.weight < brow.intensity);
  assert.equal(timeline.sample(shake.startMs + 30).brows, null);
  assert.ok(timeline.frame.head.weight > 0);
});

test('the comparison scores motion over time and keeps conversation separate', () => {
  assert.equal(gestureComparison.length, 150);
  assert.equal(gestureComparison.filter(trial => trial.kind === 'conversation').length, 30);
  const overlap = { kind: 'directed', target: 'overlap' };
  assert.ok(scoreGestureComparison(overlap, scheduleCues([{ id: 'eyes_glance_left' }, { id: 'brow_raise' }])).matched);
  assert.ok(!scoreGestureComparison(overlap, scheduleCues([{ id: 'eyes_glance_left' }, { id: 'brow_raise', startMs: 680 }])).matched);
  const doubleTake = { kind: 'directed', target: 'doubleTake' };
  assert.ok(scoreGestureComparison(doubleTake, scheduleCues([{ id: 'double_take' }])).matched);
  assert.ok(scoreGestureComparison(doubleTake, scheduleCues([
    { id: 'head_turn_left' }, { id: 'eyes_glance_left' }, { id: 'head_turn_right', startMs: 850 },
  ])).matched);
  assert.equal(scoreGestureComparison({ kind: 'conversation' }, []), null);
});

test('the body-part index matches every cue region', () => {
  const { bodyParts, cues } = reactionCatalog();
  for (const cue of cues) {
    const indexed = bodyParts.filter(part => part.cueIds.includes(cue.id)).map(part => part.id);
    assert.deepEqual(new Set(indexed), new Set(cue.regions));
  }
});

test('cue validation preserves repeated and cross-family choices within stage limits', () => {
  const choices = ['double_take', 'open_palm', 'small_smile', 'double_take'];
  const { cues, rejected } = governedCues(choices.map(id => ({ id })));
  assert.deepEqual(cues.map(cue => cue.id), choices);
  assert.deepEqual(rejected, []);
});

test('relative beats reuse the region scheduler for serial and simultaneous moves', () => {
  const { cues, rejected } = governedCues([
    { id: 'double_take' }, { id: 'open_palm', timing: 'together' }, { id: 'small_smile', timing: 'then' },
  ]);
  assert.deepEqual(rejected, []);
  assert.deepEqual(scheduleCues(cues).map(({ id, startMs }) => [id, startMs]), [
    ['double_take', 0], ['open_palm', 0], ['small_smile', 1390],
  ]);
});

test('ambient channels keep independent phases across a minute and a pause', () => {
  const same = (a, b) => Math.abs(a - b) < 1e-10;
  const cycles = Object.values(AMBIENT_CYCLES);
  assert.deepEqual(cycles.map(cycle => cycle.periodMs), [4700, 7300, 5900, 8300]);
  for (const cycle of cycles) {
    assert.ok(same(sampleCycle(1234, cycle), sampleCycle(1234 + cycle.periodMs, cycle)));
    assert.ok(cycles.some(other => !same(sampleCycle(1234, other), sampleCycle(1234 + cycle.periodMs, other))));
  }

  const startedAt = 1100;
  const continuous = new AmbientMotion(startedAt);
  const skipped = new AmbientMotion(startedAt);
  const calm = { outlook: 0, energy: 0, edge: 0 };
  const started = structuredClone(continuous.sample(startedAt, calm, 1));
  for (let time = startedAt + 100; time < 61100; time += 100) continuous.sample(time, calm, 1);
  assert.ok(Object.values(skipped.sample(30000, calm, 0)).flat().every(degrees => degrees === 0));
  const resumed = structuredClone(skipped.sample(61100, calm, 1));
  assert.deepEqual(resumed, continuous.sample(61100, calm, 1));
  assert.notDeepEqual(resumed, started);
  const energized = continuous.sample(61100, { ...calm, energy: 0.4 }, 1);
  assert.ok(same(energized.head[1], resumed.head[1] * 1.22));
  assert.ok(same(energized.chest[0], resumed.chest[0] * 1.22));
});

test('resting posture combines all eight affect corners and tension quiets the idle rhythms', () => {
  const posture = new AffectPosture();
  const baseline = structuredClone(posture.sample({ outlook: 0, energy: 0, edge: 0 }));
  assert.ok(Object.values(baseline).flat().every(angle => angle === 0));
  const corners = new Set();
  for (const outlook of [-1.25, 0.75]) {
    for (const energy of [-0.35, 0.65]) {
      for (const edge of [-0.05, 0.95]) {
        const frame = posture.sample({ outlook, energy, edge });
        assert.ok(Object.values(frame).flat().every(angle => Number.isFinite(angle) && Math.abs(angle) < 10));
        assert.ok(Object.keys(frame).every(bone => bone !== 'hips' && !bone.includes('Leg')));
        corners.add(JSON.stringify(frame));
      }
    }
  }
  assert.equal(corners.size, 8);
  const open = structuredClone(posture.sample({ outlook: 0.75, energy: 0, edge: 0 }));
  const closed = structuredClone(posture.sample({ outlook: -1.25, energy: 0, edge: 0 }));
  assert.ok(open.chest[0] < closed.chest[0]);
  assert.ok(open.leftShoulder[1] > closed.leftShoulder[1]);
  const alert = structuredClone(posture.sample({ outlook: 0, energy: 0.65, edge: 0 }));
  const tired = structuredClone(posture.sample({ outlook: 0, energy: -0.35, edge: 0 }));
  assert.ok(alert.spine[0] > tired.spine[0] && alert.chest[0] < tired.chest[0]);

  const braced = posture.sample({ outlook: 0, energy: 0.65, edge: 0.95 });
  assert.ok(braced.leftShoulder[2] > alert.leftShoulder[2]);
  const ambient = new AmbientMotion(0);
  const relaxed = structuredClone(ambient.sample(2400, { energy: 0.65, edge: 0 }, 1));
  const quiet = ambient.sample(2400, { energy: 0.65, edge: 0.95 }, 1);
  assert.ok(Math.abs(quiet.head[1]) < Math.abs(relaxed.head[1]) * 0.4);
  assert.ok(Math.abs(quiet.leftShoulder[2]) < Math.abs(relaxed.leftShoulder[2]) * 0.5);
  assert.equal(quiet.spine[0], relaxed.spine[0]);
});

test('intentional cues ease their hold on posture as they finish or are stopped', () => {
  const timeline = new CueTimeline(() => {});
  const [cue] = scheduleCues([{ id: 'slow_realization' }]);
  timeline.play({ id: 'natural', cues: [cue] }, 1000);
  assert.ok(timeline.sample(1050).head.override < 0.3);
  assert.equal(timeline.sample(1300).head.override, 1);
  assert.ok(timeline.sample(1000 + cue.durationMs - 60).head.override < 0.3);
  assert.equal(timeline.sample(1000 + cue.durationMs).head, null);

  timeline.play({ id: 'interrupt', cues: [cue] }, 5000);
  timeline.sample(5500);
  timeline.stop();
  assert.equal(timeline.sample(5590).head.override, 0.5);
  assert.equal(timeline.sample(5680).head, null);
});

test('speaking styles follow the appraisal, affect, and delivery clock', () => {
  const speaking = new SpeakingMotion();
  assert.equal(speaking.sample(1000, 0), null);
  const measure = (reaction, intensity, energy) => {
    speaking.start({ reaction, intensity, durationMs: 6200 }, 1000);
    const frames = [1250, 1430, 1890].map(time => structuredClone(speaking.sample(time, energy)));
    assert.ok(speaking.sample(7000, energy), 'the animation outlives the old fixed reply pulse');
    assert.equal(speaking.sample(7200, energy), null);
    return frames;
  };
  const styleIds = ['joy', 'excitement', 'curiosity', 'anger', 'anxiety', 'sadness'];
  const styles = [measure(null, 3, 0), ...styleIds.map(reaction => measure(reaction, 3, 0))];
  assert.equal(new Set(styles.map(style => JSON.stringify(style))).size, 7);
  assert.deepEqual(measure('amused', 3, 0), measure('joy', 3, 0), 'an old family name moves like its emotion');
  const reach = style => Math.max(...style.flatMap(frame => [Math.abs(frame.leftUpperArm[0]), Math.abs(frame.rightUpperArm[0])]));
  assert.ok(reach(measure('joy', 5, 0)) > reach(measure('joy', 1, 0)));
  assert.ok(reach(measure('joy', 3, 0.5)) > reach(measure('joy', 3, -0.5)));
  assert.ok(reach(measure('joy', 3, 0)) > reach(measure('anger', 3, 0)));

  speaking.start({ durationMs: 4000 }, 1000);
  speaking.stop(1500);
  assert.ok(speaking.sample(1550, 0));
  assert.equal(speaking.sample(1940, 0), null);
});

test('gestures land on sentences: Steve names the sentence, never a start time', () => {
  const { cues, rejected } = governedCues([
    { id: 'brow_raise', startMs: 3000 }, { id: 'head_shake', sentence: 3 }, { id: 'brow_pop', sentence: 3, timing: 'then' },
    { id: 'open_palm', sentence: 2, timing: 'then' }, { id: 'small_smile', sentence: 0 },
  ]);
  assert.deepEqual(rejected, ['Invalid intensity, timing, sentence, or hold for small_smile.']);
  assert.deepEqual(cues.map(({ id, sentence, startMs }) => [id, sentence, startMs]), [
    ['brow_raise', 1, 0], ['head_shake', 3, 0], ['brow_pop', 3, 920], ['open_palm', 2, 0],
  ], 'a model start time is ignored, and "then" only follows a cue in the same sentence');
  const scheduled = scheduleCues([{ id: 'brow_raise', sentence: 1 }, { id: 'brow_pop', sentence: 2 }]);
  assert.deepEqual(scheduled.map(cue => cue.startMs), [0, 0], 'each sentence starts its own clock for busy body parts');
});

test('sentences are counted the way the voice splits them, with word-paced estimates', () => {
  assert.deepEqual(sentenceStartsMs('Oh no. You did not, did you? [laughing] Okay fine'), [0, 2 * 285, 7 * 285]);
  assert.deepEqual(sentenceStartsMs('One long thought, with a clause that keeps going and going for quite a while, and then ends.'), [0]);
  assert.deepEqual(sentenceStartsMs(''), []);
});

test('anchored cues wait for their sentence, by estimate or by the voice', () => {
  const cues = scheduleCues([{ id: 'brow_raise', sentence: 1 }, { id: 'head_shake', sentence: 2 }, { id: 'brow_pop', sentence: 3 }]);
  const events = [];
  const estimate = new CueTimeline(event => events.push(event));
  estimate.play({ id: 'est', cues, anchor: 'estimate', sentenceStartsMs: [0, 2000, 5000] }, 1000);
  assert.ok(estimate.sample(1100).brows);
  assert.equal(estimate.sample(2900).head, null);
  assert.ok(estimate.sample(3100).head, 'sentence 2 starts at its estimate');

  const voiced = new CueTimeline(event => events.push(event));
  voiced.play({ id: 'voiced', cues, anchor: 'voice', turnId: 't1', sentenceStartsMs: [0, 2000, 5000] }, 1000, new Map([[1, 400]]));
  assert.ok(voiced.sample(1100).brows, 'a sentence already heard plays from when the cues arrived');
  assert.equal(voiced.sample(9000).head, null, 'sentence 2 waits for the voice, however late it runs');
  voiced.hear('other-turn', 2, 9000);
  assert.equal(voiced.sample(9100).head, null, 'another turn’s voice does not move this one');
  voiced.hear('t1', 2, 9000);
  assert.ok(voiced.sample(9100).head);
  voiced.abandon('t1');
  voiced.afterRender();
  assert.deepEqual(events.filter(e => e.id === 'voiced' && e.status === 'skipped').map(e => e.index), [2],
    'when he stops talking, a sentence never reached skips its cues');

  const late = new CueTimeline(event => events.push(event));
  late.play({ id: 'late', cues, anchor: 'voice', turnId: 't2' }, 1000, new Map([[1, 0], [2, 500]]));
  late.afterRender();
  assert.deepEqual(events.filter(e => e.id === 'late').map(e => [e.index, e.status]), [[0, 'skipped']],
    'cues for a sentence already passed are skipped');
  assert.ok(late.sample(1100).head);

  const plain = new CueTimeline(() => {});
  plain.play({ id: 'plain', cues }, 0);
  assert.ok(plain.sample(100).brows && plain.sample(100).head, 'without an anchor, sentences are ignored');
});

test('the stage performance tells the stage how to anchor and records each sentence', () => {
  const sent = [];
  const stage = { readyState: 1, send: message => sent.push(JSON.parse(message)) };
  const player = createStagePerformance({ getStages: () => [stage], publish: message => sent.push(message), voiceStage: () => stage });
  player.play([{ id: 'brow_raise', sentence: 1 }, { id: 'head_shake', sentence: 9 }], { id: 'turn-1' },
    { text: 'Hey there. Big news today, honestly.', voice: true });
  const play = sent.find(message => message.type === 'performance_play');
  assert.equal(play.anchor, 'voice');
  assert.equal(play.turnId, 'turn-1');
  assert.deepEqual(play.sentenceStartsMs, [0, 2 * 285]);
  assert.deepEqual(play.cues.map(cue => cue.sentence), [1, 2], 'a sentence past the end lands on the last one');
  const state = sent.find(message => message.type === 'performance_state');
  assert.deepEqual(state.receipts[0].cues.map(cue => [cue.sentence, cue.sentenceAtMs]), [[1, 0], [2, 570]]);
  player.stop();

  const plays = [];
  const listener = { readyState: 1, send: message => plays.push(['voice', JSON.parse(message)]) };
  const watcher = { readyState: 1, send: message => plays.push(['other', JSON.parse(message)]) };
  const both = createStagePerformance({ getStages: () => [listener, watcher], publish() {}, voiceStage: () => listener });
  both.play([{ id: 'brow_raise', sentence: 1 }], { id: 'turn-2' }, { text: 'Hi. Bye.', voice: true });
  assert.deepEqual(plays.filter(([, m]) => m.type === 'performance_play').map(([who, m]) => [who, m.anchor]),
    [['voice', 'voice'], ['other', 'estimate']], 'only the stage playing the voice waits for it');
  both.stop();

  sent.length = 0;
  player.play([{ id: 'brow_raise' }]);
  assert.equal(sent.find(message => message.type === 'performance_play').anchor, undefined);
  player.stop();
});

test('speaking motion follows audible voice past the estimate and eases out when it goes quiet', () => {
  const speaking = new SpeakingMotion();
  speaking.start({ reaction: 'happy', intensity: 3, durationMs: 2000 }, 1000);
  speaking.sustain({ reaction: 'happy', intensity: 3 }, 1500);
  assert.ok(speaking.sample(40000, 0), 'audible speech keeps him moving well past the estimate');
  assert.ok(speaking.isActive(40000));
  speaking.stop(40000);
  assert.ok(speaking.sample(40200, 0));
  assert.equal(speaking.sample(40500, 0), null);
  assert.equal(speaking.isActive(40500), false);

  speaking.sustain({ reaction: 'sad' }, 50000);
  assert.ok(speaking.sample(50300, 0), 'audio after he went still starts a fresh open-ended motion');
  assert.equal(speaking.profile.tempo, 0.34);
});

test('speaking previews ease between styles and hold between gestures', () => {
  const speaking = new SpeakingMotion();
  speaking.start({ reaction: 'amused', intensity: 5, durationMs: 4200 }, 1000);
  const previous = structuredClone(speaking.sample(1600, 0));
  speaking.start({ reaction: 'annoyed', intensity: 5, durationMs: 4200 }, 1600);
  assert.deepEqual(speaking.sample(1600, 0), previous);
  const angles = [];
  for (let now = 1900; now < 4800; now += 16) {
    angles.push(speaking.sample(now, 0).rightUpperArm[0]);
  }
  assert.ok(angles.slice(1).every((angle, i) => Math.abs(angle - angles[i]) < 0.3));
  assert.ok(angles.filter(angle => angle === 0).length > 60);
});

test('each reaction has a family of cues and specific tags rank the whole family', () => {
  const { families, cues } = reactionCatalog();
  assert.deepEqual(families.map(family => family.id), ['joy', 'excitement', 'curiosity', 'anger', 'anxiety', 'sadness']);
  assert.equal(new Set(cues.map(cue => cue.id)).size, cues.length);
  assert.equal(new Set(cues.map(cue => cue.label)).size, cues.length);
  for (const family of families) {
    assert.ok(family.cueIds.length);
    for (const reaction of family.reactions) {
      const ranked = cuesForReaction(reaction.id);
      assert.ok(ranked[0].reactions.includes(reaction.id), reaction.id);
      assert.deepEqual(new Set(ranked.map(cue => cue.id)), new Set(family.cueIds));
    }
  }
  const curious = cuesForReaction('curiosity', ['what happens next']);
  assert.ok(curious[0].reactions.includes('curiosity.unexplored_consequence'));
  assert.deepEqual(cuesForReaction('curious'), cuesForReaction('curiosity'), 'an old family name finds its emotion family');
  assert.throws(() => scheduleCues([request('invented')]), /known cue/);
  assert.throws(() => scheduleCues([{ ...request('small_smile'), intensity: 2 }]), /valid intensity/);
});

test('the active catalog consolidates duplicate moves and keeps legacy playback available', () => {
  const { cues, bodyParts } = reactionCatalog();
  const activeIds = new Set(cues.map(cue => cue.id));
  assert.deepEqual(cues.filter(cue => /side-eye/i.test(cue.label)).map(cue => [cue.id, cue.label]), [
    ['slow_side_eye', 'Side-eye'],
  ]);
  for (const [retiredId, keptId] of [
    ['side_eye', 'slow_side_eye'], ['bright_eyes', 'brow_pop'], ['open_palm', 'questioning_palm'],
    ['subtle_smirk', 'knowing_grin'], ['look_down', 'eyes_drop'],
  ]) {
    assert.ok(activeIds.has(keptId), keptId);
    assert.ok(!activeIds.has(retiredId), retiredId);
    assert.ok(bodyParts.every(part => !part.cueIds.includes(retiredId)), retiredId);
    const [oldCue] = scheduleCues([{ id: retiredId }]);
    assert.equal(oldCue.id, retiredId);
    const kept = cues.find(cue => cue.id === keptId);
    assert.ok(oldCue.reactions.every(tag => kept.reactions.includes(tag)), retiredId);
  }
  const [legacy] = scheduleCues([{ id: 'side_eye', intensity: 0.8 }]);
  assert.deepEqual(legacy.regions, ['gaze']);
  assert.deepEqual(legacy.motion.gaze, [-0.75, 0.025]);
  assert.ok(cues.every(cue => (cue.overlaps ?? []).every(id => activeIds.has(id))));
});

test('every active movement plays through its authored regions and returns to idle', () => {
  for (const cue of reactionCatalog().cues) {
    const events = [];
    const timeline = new CueTimeline(event => events.push(event.status));
    timeline.play({ id: cue.id, cues: scheduleCues([{ id: cue.id }]) }, 0);
    const moved = new Set();
    for (let step = 1; step < 20; step++) {
      const frame = timeline.sample(cue.durationMs * step / 20);
      for (const region of cue.regions) if (frame[region]?.weight) moved.add(region);
      timeline.afterRender();
    }
    assert.deepEqual(moved, new Set(cue.regions), cue.id);
    const finalFrame = timeline.sample(cue.durationMs);
    timeline.afterRender();
    assert.ok(cue.regions.every(region => finalFrame[region] === null), cue.id);
    assert.deepEqual(events, ['playing', 'played'], cue.id);
  }
  const [doublePump] = scheduleCues([{ id: 'double_pump' }]);
  assert.ok(doublePump.tracks.arms.motion.bones.leftUpperArm);
  assert.ok(doublePump.tracks.arms.motion.bones.rightUpperArm);
});

test('Trying to rally lifts the head, sags, and returns eye contact', () => {
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'rally', cues: scheduleCues([{ id: 'trying_to_rally' }]) }, 0);
  assert.ok(timeline.sample(1030).head.weight < 0);
  const sag = timeline.sample(1690);
  assert.ok(sag.head.weight > 0.8);
  assert.ok(sag.gaze.weight > 0.8);
  const recovered = timeline.sample(2640);
  assert.ok(recovered.gaze.weight < 0.02);
  assert.ok(recovered.head.weight < 0.09);
});

test('Act natural flinches before returning a polite smile', () => {
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'natural', cues: scheduleCues([{ id: 'act_natural' }]) }, 0);
  const before = timeline.sample(650);
  assert.ok(before.gaze.weight > 0.6);
  const flinch = timeline.sample(1020);
  const flinchStrength = flinch.torso.weight;
  const recovered = timeline.sample(1740);
  assert.ok(flinchStrength > 0.8);
  assert.ok(recovered.torso.weight < 0);
  assert.ok(recovered.face.weight > 0.8);
});

test('Last straw holds the stare before the final palm beat', () => {
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'straw', cues: scheduleCues([{ id: 'last_straw' }]) }, 0);
  const pause = timeline.sample(960);
  assert.ok(pause.face.weight > 0.4);
  assert.equal(pause.arms.weight, 0);
  assert.equal(pause.torso.weight, 0);
  const pushback = timeline.sample(1410);
  assert.ok(pushback.arms.weight > 0.8);
  assert.ok(pushback.torso.weight > 0.8);
});

test('Lost the plot starts a gesture, drops it, then shrugs', () => {
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'lost', cues: scheduleCues([{ id: 'lost_the_plot' }]) }, 0);
  const started = timeline.sample(1210).arms.weight;
  const dropped = timeline.sample(1525).arms.weight;
  const shrugged = timeline.sample(1895);
  assert.ok(started > dropped * 4);
  assert.ok(shrugged.arms.weight > started);
  assert.ok(shrugged.torso.weight > 0.7);
});

test('Connecting the dots studies first, then leans in as the idea clicks', () => {
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'dots', cues: scheduleCues([{ id: 'connecting_the_dots' }]) }, 0);
  const study = timeline.sample(520);
  assert.ok(study.gaze.weight > 0.6);
  assert.equal(study.torso.weight, 0);
  const answer = timeline.sample(1620);
  assert.ok(answer.torso.weight > 0.7);
  assert.ok(answer.face.weight > 0.7);
  assert.ok(Math.abs(answer.gaze.weight) < 0.12);
});

test('double take reverses direction and slow realization holds the reveal', () => {
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'double', cues: scheduleCues([{ id: 'double_take' }]) }, 0);
  assert.ok(timeline.sample(309).head.weight > 0);
  assert.ok(timeline.sample(695).head.weight < 0);
  timeline.play({ id: 'realization', cues: scheduleCues([{ id: 'slow_realization' }]) }, 1000);
  const processing = timeline.sample(1950).face.weight;
  const reveal = timeline.sample(2520).face.weight;
  assert.ok(reveal > processing * 5);
});

test('Amused cues reserve every region and use their authored timing and default intensity', () => {
  const amused = cuesForReaction('joy.caught_off_guard').filter(cue => cue.band);
  assert.ok(amused.every(cue => cue.description && cue.transition && cue.interruption));
  const cues = scheduleCues([{ id: 'amused_glance' }, { id: 'lean_in' }, { id: 'small_smile' }]);
  assert.deepEqual(cues.map(cue => cue.startMs), [0, 0, 1120]);
  assert.equal(cues[0].id, 'amused_glance');
  assert.equal(cues[0].intensity, 0.52);
  assert.deepEqual(cues[0].regions, ['gaze', 'head', 'face']);
  assert.equal(scheduleCues([{ id: 'subtle_smirk' }])[0].intensity, 0.5);
  assert.throws(() => scheduleCues([{ id: 'subtle_smirk', intensity: 0.9 }]), /valid intensity/);

  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'signature', cues: scheduleCues([{ id: 'failed_composure' }]) }, 0);
  const firstBeat = timeline.sample(370).face.weight;
  const recovered = timeline.sample(1320).face.weight;
  const brokeAgain = timeline.sample(1770).face.weight;
  assert.ok(brokeAgain > firstBeat && firstBeat > recovered);
  assert.equal(timeline.sample(1800).torso.id, 'failed_composure');
  timeline.stop('signature');
  assert.ok(timeline.sample(1900).torso.weight > 0);
  assert.equal(timeline.sample(1980).torso, null);
});

test('stage layers compatible cues, waits for a rendered frame, and clears the queue on stop', () => {
  const events = [];
  const timeline = new CueTimeline(event => events.push(event));
  const cues = scheduleCues([request('side_eye'), request('open_palm'), request('palm_down')]);
  timeline.play({ id: 'show', cues }, 0);
  const firstFrame = timeline.sample(200);
  assert.equal(firstFrame.gaze.id, 'side_eye');
  assert.equal(firstFrame.arms.id, 'open_palm');
  assert.equal(firstFrame.arms.weight, 0.7);
  assert.deepEqual(events, []);
  timeline.afterRender();
  assert.deepEqual(events.map(event => [event.index, event.status]), [[0, 'playing'], [1, 'playing']]);
  timeline.stop('old-show');
  assert.equal(timeline.sample(1050).arms.id, 'palm_down');
  timeline.afterRender();
  timeline.stop('show');
  assert.equal(timeline.sample(1400).arms, null);
});

test('a frame missed for the full length of a cue is marked skipped', () => {
  const events = [];
  const timeline = new CueTimeline(event => events.push(event.status));
  timeline.play({ id: 'offscreen', cues: scheduleCues([request('small_smile')]) }, 100);
  assert.equal(timeline.sample(1200).face, null);
  timeline.afterRender();
  assert.deepEqual(events, ['skipped']);
});

test('reaction words the model uses as poses map to the nearest authored pose', () => {
  assert.deepEqual(resolveModelPose('happy'), { pose: 'happy', mapped: false });
  assert.deepEqual(resolveModelPose(' Happy '), { pose: 'happy', mapped: true });
  assert.equal(resolveModelPose('amused').pose, 'happy');
  assert.equal(resolveModelPose('inquisitive').pose, 'thinking');
  assert.equal(resolveModelPose('inquisitive_tilt').pose, 'thinking');
  assert.equal(resolveModelPose('surprised').pose, 'excited');
  assert.equal(resolveModelPose('nervous').pose, 'scared');
  assert.equal(resolveModelPose('sad'), null, 'Steve has no sad pose yet, so the gate still falls back to neutral');
  assert.equal(resolveModelPose('speaking'), null, 'speaking stays automatic');
  assert.equal(resolveModelPose(42), null);
});

test('each move records what Steve asked for, what the stage did, and when it started', () => {
  const { cues, rejected } = governedCues([
    { id: 'head_turn_left', holdMs: 400 }, { id: 'brow_raise', timing: 'together' }, { id: 'head_shake', timing: 'together' },
  ]);
  assert.deepEqual(rejected, []);
  const sent = [];
  const recorded = [];
  const stage = { readyState: 1, send: message => sent.push(JSON.parse(message)) };
  const performance = createStagePerformance({ getStages: () => [stage], publish() {}, onPlayback: (trace, outcome) => recorded.push(outcome) });
  const id = performance.play(cues, { id: 'turn-1', committedAt: globalThis.performance.now() });
  const receipt = recorded.at(-1).cues;
  const turn = receipt.find(cue => cue.id === 'head_turn_left');
  const brows = receipt.find(cue => cue.id === 'brow_raise');
  const shake = receipt.find(cue => cue.id === 'head_shake');
  assert.equal(turn.holdMs, 400);
  assert.equal(turn.enterMs, Math.round(850 * 0.23));
  assert.equal(turn.independent, true);
  assert.deepEqual([brows.timing, brows.requestedStartMs, brows.startMs, brows.waitedFor], ['together', 0, 0, []],
    'brows run alongside the head turn');
  assert.deepEqual([shake.requestedStartMs, shake.waitedFor], [0, ['head']], 'the shake waits for the head to be free');
  assert.equal(shake.startMs, turn.durationMs);
  assert.equal(sent[0].type, 'performance_play');
  performance.report(stage, { id, index: brows.index, status: 'playing' });
  assert.ok(Number.isInteger(recorded.at(-1).cues.find(cue => cue.id === 'brow_raise').playedAtMs));
  performance.stop('test over');
});
