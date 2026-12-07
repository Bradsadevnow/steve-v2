# Handoff

Start with the [agent instructions](../AGENTS.md). See also the [roadmap](../ROADMAP.md), [architecture](ARCHITECTURE.md), [decisions](DECISIONS.md), and [original handoffs](../notes/README.md).

## Current state

Last updated: 2026-12-07. Checkout `main` at `adbf1aa` plus working-tree updates (Card round cockpit controls and art in progress; memory mood-stamp fix).

The agent docs use the base Manifold layout. Steve runs on Node 24 (`http://127.0.0.1:3737`). Persistent affect now uses 6 independent emotive parameters (`joy`, `sadness`, `anger`, `anxiety`, `excitement`, `curiosity`) across turn appraisal, idle/facial/pupil motion, Whimsy bed music, and mood-congruent memory recall.

| Evidence | What it establishes |
| --- | --- |
| `node --test tests/*.test.mjs`, Node 24, this checkout, 2026-12-07 (Session 8) | 173/173 passed after the memory mood-stamp and mood-similarity fix. The two new tests fail on the previous code. |
| `node --test tests/*.test.mjs`, Node 24, this checkout, 2026-12-07 | 171/171 passed across all suites after `actorId` cast routing (`girl.vrm`), Stage UI declutter, unified **Dreams & Imagination**, `imagination_dream_nodes` + `imagination_revisions`, remix-only live extension, and memory-first dream construction. |
| `node --test tests/*.test.mjs`, Node 24, this checkout, 2026-12-06 | 170/170 passed across all suites after `card_round`, 6-emotion affect, `getAffectStateForTurns`, Whimsy modulation, and Stage UI updates. Integration checks used isolated temp workspaces and mocked providers. |
| `node --test tests/cockpit.test.mjs tests/whimsy.test.mjs`, 2026-12-06 | 27/27 passed after adding the Whimsy **Mute / Unmute** toggle. |
| Live HTTP checks on `127.0.0.1:3737`, 2026-12-06 | Verified `whimsy.playing: true` default (`velvet midnight rain`, `neo_soul`, volume `35`) and server startup on port `3737`. |
| Earlier baseline checks (2026-12-05, setup & recall rehearsal) | `npm test` 154/154, `gpt-5.6-terra` 9/9 recall rehearsal, OpenAI chat/image/WAV samples, and RX 7800 XT Vulkan VoxCPM2 smoke test. Carried forward as prior baseline. |

Interactive live browser checks (Card round dialogue, 6-emotion visual inspection, Whimsy audio unlock/mute in browser) remain for the operator after the working-tree edits.

## Optional follow-up

P1-01 applies if the maintainer chooses a custom voice. The [voice setup](../README.md#run-steve) describes how to enable it.

## Session log

### Session 8: 2026-12-07: Memories keep the feeling they were made in

- **Bug:** Sleep resets mood to baseline with an `affect_event` tied to every consolidated turn, and `getAffectStateForTurns()` took the newest matching event, so every memory approved in review was stamped with the resting mood. A read-only check of the real DB found 0 of 29 active memories with `affect_json` (all predate 6-emotion), so mood-congruent recall had no effect yet.
- **Fix:** `getAffectStateForTurns()` (`server/memory.mjs`) now takes the peak 6-emotion state across the cited turns, skips `sleep_consolidation_reset` and legacy 3-axis records, and returns no stamp when none qualify. `emotionSimilarity()` (`server/affect.mjs`) is now distance-based (calm vs hyped went from 0.91 to under 0.2). Brad treats current memories as disposable while tuning, so there is no backfill.
- **Unverified:** a real chat → Sleep → review loop with live GPT; Brad runs it next.
- **Mood Prism + Emotional Universe:** The Chat sidebar's six mood bars became a holographic hexagon star (`public/js/mood-prism.js`) that opens a trapper-keeper-styled dialog (`public/js/mood-universe.js`) with a streamgraph river by default and **🍝 Rainbow Spaghetti** behind a toggle. New read-only, local-only `GET /api/affect/history` (`listAffectHistory()` in `server/memory.mjs`) serves 6-emotion points with short turn clips; legacy 3-axis records are left out. 175/175 tests passed. Checked in the browser against a throwaway server copy with seeded history (no console errors); not yet viewed against Steve's real history, which needs a restart for the new route.

### Session 7: 2026-12-07: Multi-actor cast (`girl.vrm`), Stage declutter, unified Dreams & Imagination, and memory-first dreams

- **Multi-actor cast & Stage UI:** Replaced the single `this.guest` slot with an `actors` registry keyed by `actorId` (`public/js/vrm-runtime.js`, `server/stage-performance.mjs`, `server/index.mjs`), added `/assets/girl.vrm` and **`+ Girl`** alongside **`Steve`** and **`+ Carol`** with adaptive cast spacing and `activeVoiceActor` lipsync routing. Decluttered **Stage** (`public/controls.html`, `public/js/performance-controls.js`) with body-part pills, a collapsed **Tune** dock, double-click-to-add, click-to-switch actor badges in the timeline, and `setActorCapabilities()` for future non-humanoid Rig Workshop assets.
- **Unified Dreams & Imagination:** Separated factual **Memory** (`Memory` / `Identity`) from **Dreams & Imagination**, placing **Dream Theater** directly below the **Imagination** constellation with a toggleable **Dream library** / **Inspector** sidebar and type-grouped **Assets in this dream** (`Places`, `Characters`, `Artifacts`).
- **Imagination provenance & memory-first dream construction:** Added `imagination_dream_nodes` (preserving `source_dream_id` as immutable provenance while tracking `introduced` / `referenced` / `extended` links + automatic backfill) and `imagination_revisions` (`prior_details` + `source` provenance) in `server/imagination.mjs`. Set live consolidation dream extension to `allowCreate: false` (remix-only), and updated `writeRunDream()` (`server/consolidation.mjs`) to use 3-tier personal memory injection (`selectDreamMemories` with direct evidence, 1-hop links, and semantic/mood-congruent `searchMemories` callbacks) paired with a compact conversation-anchored `sampleDreamScenePacket()`.

### Session 6: 2026-12-06–2026-12-07: Stage consolidation, 6-emotion architecture, Whimsy polish, and Card round

- **Stage tab & Move library:** Renamed **Reactions** → **Stage** (`data-view="reactions"` preserved), moved stage camera/backdrop/overlay/motion controls and **Whimsy bed music** onto **Stage**, and replaced the split Move library preview card with a full-width glowing pad grid + inline **Selected Move Dock**. Added **Mood demo on stage** button in the Stage header.
- **6-emotion affect & memory:** Replaced `{ valence, arousal, irritation }` with `{ joy, sadness, anger, anxiety, excitement, curiosity }` (`server/affect.mjs`, `reactions.mjs`, `appraisal.mjs`, `turn.mjs`), added `affect_json` + `getAffectStateForTurns()` encoding on `ltm_facts` (`server/memory.mjs`) and bounded `emotionSimilarity` ranking in `searchMemories()` (`server/memory-recall.mjs`). Wired all 6 emotions into posture, fidgeting, brow/eye glare (`Fcl_BRW_Angry`, `Fcl_EYE_Angry`, `Fcl_EYE_Close`), `Fcl_EYE_Spread` pupil/iris dilation on curiosity, color-coded cockpit/stage meters, and live read-only Whimsy modulation (`public/js/stage-whimsy.js`).
- **Whimsy UX & Card round:** Set Whimsy bed music to auto-start (`playing: true`), added one-time gesture unlock on `/stage`, moved `#whimsy-badge` to bottom-left, added **Mute / Unmute** next to **Bed Vol**, and added the `card_round` starter (`server/card-round-deck.mjs`, `369` black prompts / `358` white cards).

### Session 5: 2026-12-05: Cockpit music deck, boundary attestation, and receipt undo

Implemented Step 4 from [steve-tools.md](../notes/steve-tools.md). Added a cockpit-side YouTube IFrame player (`public/js/music-player.js`) synced to `player.deck` with transport, queue, volume, equalizer motion, and chat-turn refresh, plus the compiled boundary attestation card and one-click **Undo** on reversible tool receipts (`/api/tools/deck` and `/api/tools/undo`). Music remains off `/stage` by construction. Live YouTube IFrame playback in a browser remains to be checked interactively by the operator.

### Session 4: 2026-12-05: Add an onstage listening beat

P2-01 adds a transient lean and steadier gaze to the idle motion after 700 ms of waiting. It follows the reply lifecycle and yields to manual control. Verified the movement with the real avatar and a synthetic delayed reply in the browser. Production dialogue and memory were outside the test fixture.

### Session 3: 2026-12-05: Keep provider errors in the turn trace

Initial reply-model failures now leave a failed attempt instead of an assistant message. The cockpit offers **Retry reply**, and the retry keeps the original turn and stimulus IDs. Isolated tests reproduced the erroneous commit before the change and verified one successful commit after retry, with no provider error in the next prompt. The full suite passed.

### Session 2: 2026-12-05: Voice controls, playback receipts, and recall rehearsal

Dream Theater uses local engine readiness to disable recording controls and keeps saved narration playable. The stage and server distinguish completed phrases from interruptions, and full Turn Details shows the recorded statuses. Added the synthetic recall rehearsal and ran three live rounds. The results gave no reason to change recall weights or prompts for these cases.

### Session 1: 2026-12-05: Adopt the documentation scheme

Added the documentation map, current handoff, architecture, decision ledger, test guide, boundary notes, and roadmap. Preserved the project notes and linked the new entry points from the agent instructions. Ran the full app suite and the Manifold documentation checker. The live provider and GPU results in Current state are carried over from the earlier setup session.
