# Gesture selection benchmark

The matrix contains 100 directed rehearsals. Fifty request one movement, and fifty request two movements in sequence. Each target or pair gets two phrasings. The chain cases include pairs that share body regions and pairs that can run concurrently. Each prompt starts with fresh conversation history and baseline affect.

Run from the project root with Steve’s configured OpenAI key in `.env.local` or the environment.

```powershell
node --env-file-if-exists=.env.local scripts/run-gesture-matrix.mjs
```

Pass a number from 1 to 100 to run a shorter sample. The runner uses the app’s appraisal, reply, validation, and cue scheduler with thinking off. It uses up to three isolated workers. The production app and its live conversation data are outside the rehearsal.

## Scoring

- **Exact selection** means the model returns exactly the expected cue IDs in order. A different cue, an extra cue, or text describing the movement without selecting it misses this check.
- **Correct schedule** means the app accepts the expected cues and starts each at the requested beat. For a chain, the second movement starts after the first finishes.
- **Strict chain pass** also requires the model to request `then` or explicitly supply the correct start time. When the stage staggers a same-region pair on its own, the report counts it separately.

Every run writes the planned prompts, per-turn outcomes, and summary to `data/evaluations/gestures/`. The score measures following explicit choreography directions and scheduling the resulting cues. Visual playback quality and spontaneous gesture choice in ordinary conversation require separate scoring.

`second-cues.csv` shows the prompt, expected second cue, model’s second choice, and cue scheduled second. Its role column describes the literal slot outcome. The relevance notes column is available for reviewing whether an extra gesture fits the bit.

## December 5 baseline

GPT-5.6 Terra completed all 100 trials. The 50 chain trials included 26 with independent body regions and 24 with overlapping regions. The two phrasings did not all explicitly forbid extra gestures.

| Trial | Requested cues present in order | Exact performance |
| --- | ---: | ---: |
| Single movement | 46/50 | 21/50 |
| Two-movement chain | 45/50 | 14/50 |
| Chains with independent regions | 25/26 | 10/26 |
| Chains with overlapping regions | 20/24 | 4/24 |

All 14 exact chains requested the correct queue and scheduled it correctly. In 56 of the 100 trials, the expected movements were present in order with extra cues added.

For the chain trials, the second slot contained the requested cue in 25/50. Another gesture came before the intended second cue in 23/50, including three repeats of the first gesture. The target was absent in 2/50. In one trial Steve repeated the two palm-down beats before the brow pop, turning two beats into four. In another, he added a glare after a head shake that already included a glare. Both additions relate to the requested action, but change its duration or emphasis.

## Independent movement comparison

```powershell
node --env-file-if-exists=.env.local scripts/run-gesture-matrix.mjs --compare 150
```

Each variant receives the same 120 directed prompts and 30 standalone conversation prompts. A uses the 64 composite cues. B uses six independent controls for left and right gaze, left and right head turns, head shake, and brow raise. C sees both sets. All use the same model, appraisal, and baseline affect. The main chat uses its existing menu in all other cases.

The directed score samples the scheduled tracks for gaze, head direction, brow movement, and timing. It gives equivalent movement patterns the same score across variants. It uses stage motion as a proxy for what an audience would perceive. It does not grade naturalness or score ordinary conversation prompts as right or wrong. A cue marked removable means the measured motion still matches with that cue omitted at the existing schedule.

| Variant | Directed motion matches | Matched turns with a removable cue | Directed turns shifted by the scheduler | Reply model tokens per turn |
| --- | ---: | ---: | ---: | ---: |
| A · Composites | 50/120 | 7 | 14 | 1,069 |
| B · Independent | 114/120 | 4 | 0 | 793 |
| C · Both | 109/120 | 14 | 7 | 1,101 |

All 450 requests completed with GPT-5.6 Terra. The gaze and brow overlap matched in 0/12 composite, 12/12 independent, and 12/12 mixed trials. The double take matched in 8/12, 6/12, and 3/12. The corpus focuses on the six prototype controls, so the totals indicate performance on those movements rather than overall expressive range.

The run includes `second-cues.csv` with proposed and scheduled second movements. The `blind-replays` directory contains three anonymized triplets at the same camera framing. These are silent cue replays at default intensity. The `variant-key.json` file reveals assignments after viewing.

## Independent control timing rehearsal

The accelerated test exercised 210 sequences over 7 minutes 35 seconds of simulated stage time, including 30 interruptions. Every sequence cleared its tracks. A separate foreground browser rehearsal sampled 24 sustained sequences over 63 seconds, plus five recorded examples. It reported 82 cue starts, 67 finishes, 15 deliberately interrupted cues, and zero skips. Frame cadence stayed at about 16.7 ms through the test, and the final queue was empty. An earlier browser pass had roughly one-second gaps and missed two cues. The foreground rerun reproduced neither skip.

The native brow reached 80 percent of peak in about 280 ms. Stretching its entire motion to 2.6 seconds moved that to about 546 ms. Extending just the hold brought it back to about 278 ms. For the next timing pass, keep the quick entry and exit for a glance or brow raise and extend the time at the target. Keep a shake at its authored speed unless a deliberate slow shake is wanted. These are rehearsal timings, separate from the production cue definitions. The foreground report and recordings are in `data/evaluations/gesture-stage/2026-12-05T15-01-46-797Z/`.
