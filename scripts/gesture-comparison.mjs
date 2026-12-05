import { CueTimeline } from '../public/js/cue-timeline.js';

const directions = [
  ['eyes-left', 'Move your eyes to your left briefly.', 'eyesLeft'],
  ['eyes-right', 'Glance briefly to your right.', 'eyesRight'],
  ['head-left', 'Turn your head left, then settle.', 'headLeft'],
  ['head-right', 'Turn your head to the right for a beat.', 'headRight'],
  ['shake', 'Give a clear side-to-side head shake, like you mean no.', 'shake'],
  ['brows', 'Raise your eyebrows briefly.', 'brows'],
  ['eyes-with-brows', 'Glance left and raise your eyebrows at the same time.', 'overlap'],
  ['shake-then-brows', 'Shake your head no. Once the shake is finished, raise your eyebrows.', 'after'],
  ['head-left-then-right', 'Turn your head left first, then turn it right after the left turn finishes.', 'turns'],
  ['double-take', 'Give me a double take. Look one way, snap your head the other way, and hold that second look.', 'doubleTake'],
];

const phrasings = [
  ['Quick rehearsal.', 'Give me a short line too.'], ['Try this onstage.', 'Keep it brief.'],
  ['Do this once for the camera.', 'Then say something short.'], ['For this shot.', 'One short reply.'],
  ['Let’s run the beat.', 'Keep the rest simple.'], ['Can you show me this?', 'Let the movement carry it.'],
  ['I’m checking the animation.', 'Keep the dialogue short.'], ['Here’s the stage direction.', 'Play it once.'],
  ['Run it from the top.', 'I’m watching the movement.'], ['Let’s see it close up.', 'A quick line is plenty.'],
  ['On this beat.', 'Keep the timing clear.'], ['Okay Steve, show me.', 'Give it a clear start and finish.'],
];

const conversation = [
  'I finally labeled all the cables. I used the same label for every cable.',
  'I solved the middle-seat problem. Nobody gets a seat. Everyone stands.',
  'The dog learned to open the fridge. I’m starting to think I taught the wrong one of us.',
  'My printer says it’s out of cyan. I’m trying to scan a receipt.',
  'The moon should have a neighborhood watch. You never know who’s up there.',
  'I brought a deck of cards to the airport. Security asked what game I was playing.',
  'The best part of my budget is the row called We’ll Figure It Out.',
  'My sourdough starter has survived three moves and two relationships.',
  'I think my neighbor has eight leaf blowers. I’ve only ever seen one leaf.',
  'I got the old radio working. The first thing I heard was the weather from a town I grew up in.',
  'My phone corrected “good luck” to “good landlord.” Honestly, either would help.',
  'I told the barista my name was Batman. They called Batman before I had a chance to regret it.',
  'The tab I just closed had the only copy of my outline.',
  'I’ve decided every argument should end when someone opens a bag of chips.',
  'I passed my class. I genuinely didn’t think I was going to.',
  'My friend picked a four-hour movie for our quick movie night.',
  'The listing said “cozy kitchen.” The fridge door hits the bed.',
  'I keep accidentally buying the same book because I forget I own it.',
  'Would you trust a self-driving car if you found out it had learned exclusively from Mario Kart?',
  'I just realized the person I’ve been complaining about is in the group chat.',
  'Imagine a restaurant that serves just the crunchy edges of brownies.',
  'I’m pretty sure the cat waits until I open Zoom to do everything it’s ever wanted to do.',
  'I have a conspiracy theory that all conference badges are printed on sandpaper.',
  'I have some good news. We can finally stop talking about the airplane seat.',
  'My roommate moved out today. The house feels a lot quieter than I expected.',
  'What would you change about school if you only got to change one thing?',
  'Every time I get a reliable routine, I decide it’s boring and blow it up.',
  'The store offered me ten percent off a sword if I joined their loyalty program.',
  'What do you think the first joke on Mars will be about?',
  'The new mic sounds great. The microphone stand is leaning like it’s given up.',
];

const directed = phrasings.flatMap(([before, after], index) => directions.map(([name, line, target]) => ({
  id: `${name}-${index + 1}`, kind: 'directed', target, prompt: `${before} ${line} ${after}`,
})));
export const gestureComparison = directed.flatMap((trial, index) => index % 4 === 3
  ? [trial, { id: `chat-${Math.floor(index / 4) + 1}`, kind: 'conversation', prompt: conversation[Math.floor(index / 4)] }]
  : [trial]);

function motionSamples(scheduled) {
  const timeline = new CueTimeline(() => {});
  timeline.play({ id: 'score', cues: scheduled }, 0);
  const end = Math.max(0, ...scheduled.map(cue => cue.startMs + cue.durationMs));
  const samples = [];
  for (let time = 16; time <= end; time += 16) {
    const { head, gaze, face, brows } = timeline.sample(time);
    const yaw = ((head?.motion.bones?.head?.[1] ?? 0) + (head?.motion.bones?.neck?.[1] ?? 0)) * (head?.weight ?? 0);
    const look = (gaze?.motion.gaze?.[0] ?? 0) * (gaze?.weight ?? 0);
    const raise = ((face?.motion.morphs?.Fcl_BRW_Surprised ?? 0) + (face?.motion.expressions?.surprised ?? 0) * 0.4) * (face?.weight ?? 0)
      + (brows?.motion.morphs?.Fcl_BRW_Surprised ?? 0) * (brows?.weight ?? 0);
    samples.push({ time, eyesLeft: look < -0.25, eyesRight: look > 0.25, headLeft: yaw < -5, headRight: yaw > 5, brows: raise > 0.2 });
    timeline.afterRender();
  }
  return samples;
}

function matches(target, samples) {
  const firstLeft = samples.findIndex(sample => sample.headLeft);
  const firstRight = samples.findIndex(sample => sample.headRight);
  const reversal = firstLeft >= 0 && firstRight >= 0 && Math.abs(firstRight - firstLeft) <= 70;
  const turns = firstLeft >= 0 && firstRight > firstLeft;
  if (target === 'shake') return reversal;
  if (target === 'turns') return turns;
  if (target === 'overlap') return samples.some(sample => sample.eyesLeft && sample.brows);
  if (target === 'after') {
    const brow = samples.findIndex(sample => sample.brows);
    return reversal && brow > Math.max(firstRight, firstLeft) && samples.slice(brow).every(sample => !sample.headLeft && !sample.headRight);
  }
  if (target === 'doubleTake') {
    return reversal && samples.some(sample => sample.eyesLeft || sample.eyesRight)
      && samples.slice(Math.max(firstLeft, firstRight), Math.max(firstLeft, firstRight) + 15).filter(sample => sample.headLeft || sample.headRight).length >= 5;
  }
  return samples.some(sample => sample[target]);
}

export function scoreGestureComparison(test, scheduled) {
  if (test.kind !== 'directed') return null;
  const matched = matches(test.target, motionSamples(scheduled));
  const removable = matched ? scheduled.filter(cue => matches(test.target, motionSamples(scheduled.filter(other => other !== cue)))).map(cue => cue.id) : [];
  return { matched, removable };
}
