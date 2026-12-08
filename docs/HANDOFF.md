# Handoff

Start with the [agent instructions](../AGENTS.md). See also the [roadmap](../ROADMAP.md), [architecture](ARCHITECTURE.md), [decisions](DECISIONS.md), and [original handoffs](../notes/README.md).

## Current state

Last updated: 2026-12-08. Checkout `main` at current HEAD (`bfd850b` + Session 12 Dream Theater & docs updates).

The agent docs use the base Manifold layout. Steve runs on Node 24 (`http://127.0.0.1:3737`). Persistent affect now uses 6 independent emotive parameters (`joy`, `sadness`, `anger`, `anxiety`, `excitement`, `curiosity`) across turn appraisal, idle/facial/pupil motion, Whimsy bed music, and mood-congruent memory recall.

| Evidence | What it establishes |
| --- | --- |
| `node --test tests/*.test.mjs`, Node 24, `afdc0a8`, 2026-12-07 (Session 11) | 195/195 passed after imagination sheets, flesh-out, anchor art and the refused-anchor fallback. |
| Brad's runs on real data, 2026-12-07 | **Flesh out sheets**: 55/55, no failures (snapshot `2026-12-07T23-19-28-680Z-before-imagination-flesh-out`). **Paint all missing anchors**: 54/55, then Everair AirLink Counter painted after the plain-rewrite fallback. |
| `node --test tests/*.test.mjs`, Node 24, this checkout, 2026-12-07 (Session 8) | 173/173 passed after the memory mood-stamp and mood-similarity fix. The two new tests fail on the previous code. |
| `node --test tests/*.test.mjs`, Node 24, this checkout, 2026-12-07 | 171/171 passed across all suites after `actorId` cast routing (`girl.vrm`), Stage UI declutter, unified **Dreams & Imagination**, `imagination_dream_nodes` + `imagination_revisions`, remix-only live extension, and memory-first dream construction. |
| `node --test tests/*.test.mjs`, Node 24, this checkout, 2026-12-06 | 170/170 passed across all suites after `card_round`, 6-emotion affect, `getAffectStateForTurns`, Whimsy modulation, and Stage UI updates. Integration checks used isolated temp workspaces and mocked providers. |
| `node --test tests/cockpit.test.mjs tests/whimsy.test.mjs`, 2026-12-06 | 27/27 passed after adding the Whimsy **Mute / Unmute** toggle. |
| Live HTTP checks on `127.0.0.1:3737`, 2026-12-06 | Verified `whimsy.playing: true` default (`velvet midnight rain`, `neo_soul`, volume `35`) and server startup on port `3737`. |
| Earlier baseline checks (2026-12-05, setup & recall rehearsal) | `npm test` 154/154, `gpt-5.6-terra` 9/9 recall rehearsal, OpenAI chat/image/WAV samples, and RX 7800 XT Vulkan VoxCPM2 smoke test. Carried forward as prior baseline. |

Interactive live browser checks (Card round dialogue, 6-emotion visual inspection, Whimsy audio unlock/mute in browser) remain for the operator after the working-tree edits.

## Optional follow-up

Next planned (Brad, Session 11): use the anchors as reference images for Dream Theater pictures (the image edits endpoint takes several references), with the sheet's look text in scene prompts, and an anchor for Steve himself. Brad wants this only after the anchors were proven, which they now are. Video is a separate later choice: OpenAI shut down the Sora API on 2026-09-24 (per news reports), so it needs another provider.

P1-01 applies if the maintainer chooses a custom voice. The [voice setup](../README.md#run-steve) describes how to enable it.

## Session log

### Session 12: 2026-12-08: Blender 3D sets & props, Stage launcher, Steve stage verbs, and anchor-grounded Dream Theater

- **3D Unicorn Warehouse Assets:** Built and exported **21 props** (`public/models/props/*.glb`, saved in `blender/uw_props_stage.blend`; cut `Motorworks Utility Cart` #224 from assets and `steve.db` at Brad's request) and **22 Places** (`public/models/sets/*.glb`, with `blender/uw_break_room.blend` + `blender/textures/`), each featuring standardized `Anchor_*` Empty nodes, custom joke signage, framed posters/screens, overflowing `§12.1` wastebaskets, and accent string lights.
- **Stage Runtime & Cockpit Controls:** Added `server/stage-props.mjs` (`UW_PROP_CATALOG`, `UW_SET_CATALOG`, `Anchor_*` normalization), `loadStageSet` / `indexStageAnchors` / `loadStageProp` in `public/js/vrm-runtime.js`, `stage_set` / `stage_prop` handlers in `public/js/stage.js`, `/api/stage/sets` + `/api/stage/props` in `server/index.mjs`, and the **Blender sets & props** launcher in `public/controls.html` & `public/js/controls.js` (Stage tab). Verified live on `/stage` (`1280x720`) with `full` camera framing (`distance: 3.55, fov: 36`).
- **Steve Tool Verbs (`stage_set`, `stage_prop`, `stage_clear`):** Added to `server/tools/steve-boundary.mjs`, `server/tools/runtime.mjs`, and `server/index.mjs` (`onStageAssetChange`) so Steve can switch Blender sets and snap props onto `Anchor_*` points through the Warden gate.
- **Anchor-Grounded Dream Theater & Expanding World:** Updated `server/dream-show.mjs` (`resolveSceneAnchorImages` + `generateDreamImage`) to pass up to 16 labeled Unicorn Warehouse anchor PNGs (`image[]` via `FormData`) to OpenAI `/v1/images/edits` (`gpt-image-2`), falling back to `/v1/images/generations` when no anchors match. Switched live consolidation in `server/consolidation.mjs` to `{ allowCreate: true }` so new dreams keep expanding the world.
- **Verified:** `node --test tests/*.test.mjs` ran 200/200 passing (`tests/stage-props.test.mjs` covers all 21 prop GLBs, all 23 set GLBs, tool nominations, and `/v1/images/edits` routing).

### Session 11: 2026-12-07: Imagination sheets, flesh-out and anchor art

- **Brad's request:** imagination nodes said too little about what a place looks like or who a character is.
- **Built:** a `sheet_json` column and `SHEET_SECTIONS` per type in `imagination.mjs`; the AISF verb `SHEET` (rewrites a section, logs a `sheet` revision, rejects unknown sections). DESCRIBE is now a one-line tagline; CONSTRAIN is for world rules, not looks. Dream extension sends full sheets only for nodes the dream names (by name or alias). Anchor art uses the visual sections. `POST /api/imagination/flesh-out` runs `startFleshOut` in the background: snapshot first (no snapshot, no run), then `fleshOutNode` per node with gaps, never overwriting a written section; the memory-busy guard covers it. The inspector shows the sheet, older notes folded away, and a flesh-out card with progress.
- **Guard:** `seedImaginationFromDreams` now returns before any reset when there are no dreams, so re-seeding after the memory reset can't wipe the 55 nodes.
- **Verified:** 193 tests. On a throwaway database copy with the real model: flesh-out took its snapshot and filled 24+ of 55 nodes with no failures (about 6–10 s each); the UW Break Room and Carol from Payroll sheets matched their notes and rules. **Not run on Steve's real data**; Brad then ran it himself: 55 of 55, no failures.
- **Anchor art:** `ANCHOR_STYLE` in `imagination.mjs` (2D anime cel chibi, each subject's own colours rather than pastel, no faces on objects) replaces `HOUSE_STYLE` for anchors only; the dream slideshow is unchanged, by Brad's choice, until anchors are wired into it. Prompts now use only the look sections (no rules, habits or connected nodes); characters and objects sit on a plain off-white background instead of a transparent one. Places needed an explicit "cute diorama" line: the grim sheet text otherwise produced a realistic room. `startPaintAnchors` and `POST /api/imagination/paint-anchors` paint every node without a picture, two at a time, characters first. Test-painted Carol from Payroll, UW Break Room and the WE VALUE TOKENS banner on a database copy; all three read as one style. On the real run 54 of 55 painted; the picture check refused Everair AirLink Counter twice (`self-harm`: breathing valves, mouthpieces, "Self-Destructing O2 Canisters", "return is not possible"). Added a fallback: on a refusal, `plainVisualDescription` has GPT restate only the look in neutral visual terms and the anchor is retried once; the sheet is untouched. That counter painted on the database copy after one refusal. 195 tests.

### Session 10: 2026-12-07: Memory reset and links after review

- **Brad's request:** his memories were wiped and rebuilt, and link-finding moved out of consolidation to run after each reviewed conversation.
- **Reset (real data, at Brad's request):** snapshot `before memory reset` first. Cleared `ltm_facts`, links, suggestions, evidence, vectors, extraction records, the one consolidation run and its rejected identity proposal. Re-extracted all 9 conversations, then deleted #3–#10 at Brad's request because they predate six-emotion moods. #11 remained; Brad approved its 4 memories under the old server code, so they carry moods but have not been through a link pass (consolidation's catch-up will take them).
- **Links:** `linkAfterReview` in `memory-links.mjs`, started from `/api/proposals/review` (not on replays; one pass per conversation at a time) after the new memories are indexed. `memory_link_passes` records which memories the finder has looked at; consolidation's links step now only handles memories without a record. `refreshMemoryIndex` returns the in-flight run instead of returning early.
- **Dreams (`selectDreamMemories` in `consolidation.mjs`):** callbacks had never worked (it iterated `searchMemories`' result object, and a silent `catch` hid the error); a busy conversation could lose its own memories to the 12-memory limit. Now ordered own → linked → up to 4 callbacks (meaning search via `prepareMemoryQuery`, the dreamed turns' peak mood, Steve's own first, none from the dreamed turns), each with a `feeling`. "user" joined recall's stop words, because every memory about Brad starts with "The user". The dream transcript was 3,200 characters filled from the start (conversation #11 lost its last 9 of 22 turns); now 12,000 per conversation, turns clipped at 900, filled from both ends with a marker for any skipped middle (#11 now fits whole, 9,692 characters, checked on a database copy). 190 tests; no live dream was run.
- **Verified:** 188 tests. Live on a throwaway copy of the database with the real model: approving conversation #11's memories produced 3 sensible links among the 4; the copy also exposed that replayed approvals each started a pass (fixed, rechecked live). Tuning the prompt on a larger library is not done.

### Session 9: 2026-12-07: Search with pictures, the rickroll, and per-turn tool cards

- **Brad's decision:** Steve only needs web search, plus the rickroll. `steve-boundary.mjs` now permits just `web_search` and `rickroll`; every other verb stays declared with `permitted: false`. Tests that exercise gate machinery through those verbs use a test-only copy of the boundary with every verb on.
- **Gate:** args may be marked `optional: true` (required ones must be present, nothing undeclared allowed, never in a `what` binding); the attestation lists optional args as `name?`. The coordinator enforces `cooldownSec` from TOOLMETA before the gate, like the budget (`rickroll`: 3600).
- **Search:** asks for 3 to 6 factual notes instead of a finished answer. `image:<subject>` triggers a Wikimedia Commons lookup (`server/tools/wikimedia.mjs`, generic User-Agent, 6 s timeout, only `upload.wikimedia.org` / `thumb.wikimedia.org` pictures). The follow-up pass attaches it as a low-detail image in a labelled user message and retries without it on failure.
- **Cockpit:** the "Steve's hands" sidebar section and the YouTube music deck are gone; status, Freeze and budget moved to **Settings → Steve's tools**. Chat shows `tool-cards.js` cards. The rickroll plays once per receipt in a floating player outside the chat log (remembered in `localStorage`), with a YouTube link fallback.
- **Verified:** 187+ tests. Live on a throwaway copy with tools on (own data, real key): an axolotl search worked but exposed that Commons thumbnails now come from `thumb.wikimedia.org` (fixed and tested); a red panda search showed the picture and Steve described it; a direct call confirmed the model sees a low-detail Commons picture (~231 prompt tokens for picture plus question). A dared rickroll fired, but YouTube showed "This video is unavailable" for the official video embedded in the in-app browser while another video embedded fine. Whether it plays in Brad's own browser is unverified; the link fallback covers it.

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
