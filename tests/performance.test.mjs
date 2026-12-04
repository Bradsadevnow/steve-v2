import assert from 'node:assert/strict';
import test from 'node:test';
import { CueTimeline } from '../public/js/cue-timeline.js';
import { cuesForReaction, reactionCatalog, scheduleCues } from '../server/reactions.mjs';

const request = (id, startMs = 0) => ({ id, startMs, intensity: 0.7 });

test('each reaction has a family of cues and specific tags rank the whole family', () => {
  const { families, cues } = reactionCatalog();
  assert.equal(families.length, 10);
  assert.equal(cues.length, 84);
  assert.equal(new Set(cues.map(cue => cue.id)).size, cues.length);
  for (const family of families) {
    assert.ok(family.cueIds.length);
    for (const reaction of family.reactions) {
      const ranked = cuesForReaction(reaction.id);
      assert.ok(ranked[0].reactions.includes(reaction.id), reaction.id);
      assert.deepEqual(new Set(ranked.map(cue => cue.id)), new Set(family.cueIds));
    }
  }
  assert.equal(cuesForReaction('curious', ['what happens next'])[0].id, 'lean_in');
  assert.throws(() => scheduleCues([request('invented')]), /known cue/);
  assert.throws(() => scheduleCues([{ ...request('small_smile'), intensity: 2 }]), /valid intensity/);
});

test('each of the eight movement families plays nine authored presets and returns to idle', () => {
  const happy = cuesForReaction('happy').filter(cue => cue.band);
  const rehearsed = ['happy', 'amused', 'surprised', 'curious', 'confused', 'annoyed', 'nervous', 'sad'].flatMap(id => {
    const cues = cuesForReaction(id).filter(cue => cue.band);
    assert.equal(cues.length, 9, id);
    return cues;
  });
  for (const cue of rehearsed) {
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
  const doublePump = happy.find(cue => cue.id === 'double_pump');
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
  const amused = cuesForReaction('amused').filter(cue => cue.band);
  assert.equal(amused.length, 9);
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
