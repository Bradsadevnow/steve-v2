# Steve independent movement handoff

Brad approved making independent gestures the everyday model controls, keeping a few authored performances, and testing how many motions the rig can stack. The goal is readable onstage behavior. Keep appraisal and affect separate from the selected movements. Avoid gesture matchers or rules that replace the model’s choice with a scripted one.

## What’s in the working tree

- The regular prompt gives Steve six independent moves for left and right gaze, left and right head turns, head shake, and brow raise. A compact, separate list has ten authored cues, including Double take and Failed composure. Previously registered cue IDs remain usable by the stage and replay.
- `holdMs` means time at the target. Glances, turns, and brow raise accept 0–2,200 ms, with fixed entry and release timing. Head shake and authored cues use their native timing. The queue uses the adjusted duration for `then`, and Behavior replays retain the hold.
- The cockpit’s Reactions tab has an Independent moves filter and a Hold input on compatible moves. The stage has three independent regions available for stacking right now: gaze, head, and brows. A whole-face cue reserves the brows as well.
- Key code is in `server/independent-cues.mjs`, `server/reactions.mjs`, `server/turn.mjs`, `server/stage-performance.mjs`, and `public/js/performance-controls.js`.

## Verification and current run

- The 450-trial A/B/C benchmark put independent moves at 114/120 on the directed tasks, composites at 50/120, and the combined menu at 109/120. The benchmark measured motion patterns. The separate conversation prompts and anonymized clips are available for judging naturalness. See `notes/gesture-matrix.md`.
- A foreground timing rehearsal completed 82 cue starts, 67 finishes, and 15 deliberate interruptions with zero skips and an empty final queue. Preserving the original transitions got a held brow raise to 80 percent of peak in about 278 ms, versus 546 ms when the whole movement was stretched.
- All 48 automated tests passed. The isolated browser passed all nine combinations of one, two, and three simultaneous moves with 400, 1,200, and 2,200 ms holds. A fourth cue sharing the head track waited 1,101 ms for the preceding head turn to finish. Eyes left and Brow raise were visibly playing together in the browser.
- GPT-5.6 Terra passed both real prompts. It started gaze, brow raise, and head turn together with 1,000 ms holds. It also held the brow raise for 1,500 ms and started the 920 ms shake at 1,951 ms, after the brow release. Every selected cue reported `played`. Full results are in `data/evaluations/gesture-stack/2026-12-05T15-14-02-577Z/report.json`.

## Resume from here

Use the stack report to distinguish what the model requested from what the scheduler played. Three simultaneous tracks are verified for this rig and cue set. To grow the stack, add one new anatomical region at a time and verify it onstage before widening the model menu. Keep the authored double take available during that work.

The working tree contains earlier uncommitted work alongside these changes. The rehearsal used isolated state and did not restart Steve’s running server. Keep credentials and evaluation output under the existing ignored paths. Commit or push only if Brad asks.
