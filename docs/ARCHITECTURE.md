# Architecture

Steve runs as one Node server with a cockpit at `/controls` and a browser-rendered stage at `/stage`. The cockpit sends chat and operator actions to the server. A chat turn appraises the stimulus, recalls memory, and validates the model's reply before committing the result. The stage receives poses, cues, and streamed audio over the server's WebSocket connection. SQLite stores conversation and memory state. See the [feature inventory](../FEATURES.md) for the operator's view and the [security boundaries](SECURITY.md) for the data that can leave the process.

## Code map

| Area | Files |
| --- | --- |
| Turn pipeline, affect, and activities | `server/turn.mjs`, `server/affect.mjs`, `server/appraisal.mjs`, `server/llm.mjs`, `server/activity-registry.mjs`, `server/card-round-deck.mjs` |
| Gestures | `server/reactions.mjs` (six emotion families, legacy-name map, catalog, `governedCues`, `scheduleCues`), one cue file per family (`server/joy-cues.mjs` … `server/sadness-cues.mjs`), `server/independent-cues.mjs`, `public/js/feelings.js` (shared feeling names, colours and old-name map), `server/stage-performance.mjs`, `public/js/cue-timeline.js` |
| Voice | `server/voice-engine.mjs` (local VoxCPM2), `server/voice-stream.mjs`, `public/js/stage-voice.js`, `public/js/lip-sync.js` |
| Stage & Whimsy | `public/stage.html`, `public/js/stage.js`, `public/js/vrm-runtime.js`, `public/js/affect-posture.js`, `public/js/ambient-motion.js`, `public/js/stage-whimsy.js`, `public/js/speaking-motion.js`, `public/js/vfx-layer.js` |
| Memory, identity, and imagination | `server/memory.mjs` (schema), `server/memory-recall.mjs`, `server/memory-links.mjs`, `server/consolidation.mjs`, `server/memory-snapshots.mjs`, `server/imagination.mjs`, `public/js/imagination-panel.js` |
| Dreams and Dream Theater | `server/consolidation.mjs` (writes dreams), `server/dream-show.mjs`, `public/js/dream-controls.js`, `public/js/dream-frame.js`, [spec](../notes/dream-theater.md) |
| Cockpit | `public/controls.html`, `public/js/controls.js`, `public/css/cockpit.css`, one module per panel in `public/js/` |
| Tools (Steve's hands) | `server/tools/` (`gate.mjs` kernel, `steve-boundary.mjs` boundary+verbs, `destructive-guard.mjs`, `coordinator.mjs`, `web-search.mjs`, `wikimedia.mjs`, `runtime.mjs`), wired into `server/turn.mjs`; cockpit `public/js/tools-panel.js` + `/api/tools` in `server/index.mjs`. Spec: [notes/steve-tools.md](../notes/steve-tools.md). See the tool contract below. |
| Sparkle | `public/js/sparkle.js` (cockpit), `public/js/vfx-layer.js` (stage particles) |

## Art map

| Art | Where | Notes |
| --- | --- | --- |
| Steve's avatar | `Steve.vrm` (root), served as `/assets/Steve.vrm`; source `model.vroid`; backup `Steve_original_backup.vrm` | VRoid model. Expressions use Fcl_* morphs; the stage builds upper-face-only variants (Fcl_BRW_*, Fcl_EYE_*) so emotion never fights lipsync. Keep those morph names if the model is re-exported. |
| Outfits & co-host | `outfits/*.vrm` (Steve variants + `Carol_from_Payroll.vrm`) | Alternate VRMs; Carol can be toggled onto `/stage` from the **Stage** Cast bar. |
| Stage room | `blender/hostage_studio.blend` → `public/models/hostage_studio.glb` | Loaded by `vrm-runtime.js`. Export as GLB to the same path. |
| Animations | `public/animations/*.vrma` | See [public/animations/README.md](../public/animations/README.md) for drop-in clips. |
| Cockpit stickers and labels | `public/assets/*.png`, sticker classes in `public/css/cockpit.css` | Nav buttons are sticker images. `Glittery Kawaii Cat “Steve” Sticker.png` in the root is the source sticker. |
| Stream Deck | `content/stream-deck/` | Button art and labels. |
| Dream pictures | Wide and detail images under `data/dreams/shows/<id>/` | Style is the `HOUSE_STYLE` constant in `server/dream-show.mjs`: chibi and adorable, ever and always. Image model is `DREAM_IMAGE_MODEL`. |
| Imagination anchors | `data/imagination/anchors/<id>.png` | One reference picture per node. Style is `ANCHOR_STYLE` in `server/imagination.mjs` (2D anime cel chibi, the subject's own colours, no faces on objects), painted from the sheet's look sections. Not yet used as references for dream pictures. |
| Dream frame on stage | `public/js/dream-frame.js` (its CSS is inside the module) | Bottom-third slideshow: border in the scene's feeling colour, crossfade, drift, star bursts. |
| Feeling colours | `[data-feeling]` rules in `public/css/cockpit.css`, `FEELING_COLORS` in `dream-frame.js`, `MOOD_COLORS` in `vfx-layer.js` | Keep these in step when changing the palette. |

## Contracts to preserve

- **Prompt layout.** Bump `PROMPT_LAYOUT_VERSION` when the prompt layout changes. [Turn pipeline](../server/turn.mjs)
- **Cue timing.** Model cues carry sentence numbers. The stage releases them against audible sentences or estimated timing. Chat and Dream Theater share the 60-move limit (`MAX_PERFORMANCE_CUES`), including a dream scene's entrance beat; a move may start up to 20 s into its sentence (`MAX_CUE_START_MS`). Holds stretch every track of a move at its peak (`withHold`/`heldTracks` in `reactions.mjs`); the live menu adds the current feelings' moves (`liveGestureCatalog(reactions)`). [Cue governance](../server/reactions.mjs) · [Stage timeline](../public/js/cue-timeline.js) · [Dream player](../server/dream-show.mjs)
- **Performance and voice.** Dream scenes reuse the chat stage delivery and cue path. VoxCPM2 streams PCM in chat and records the narration for Dream Theater. The whole-reply clip path can speak chat when the local engine is unavailable. [Server wiring](../server/index.mjs) · [Voice stream](../server/voice-stream.mjs) · [Dream player](../server/dream-show.mjs)
- **Waiting for a reply.** The server sends a turn-scoped listening event after 700 ms. The stage blends it into Idle Motion and ends it on speech, turn completion, or manual pose and cue control. The event is transient and uses the waiting time already present in the turn. [Server](../server/index.mjs) · [Stage](../public/js/stage.js) · [Ambient motion](../public/js/ambient-motion.js)
- **Voice playback receipts.** The stage reports a completed phrase after the synthesis end marker and audio completion. An interruption can confirm the phrase started without establishing which words played. New `playedText` receipts include complete phrases only. The details view uses per-phrase statuses for earlier records. [Stage voice](../public/js/stage-voice.js) · [Receipts](../server/voice-stream.mjs) · [Turn Details](../public/js/behavior-controls.js)
- **Provider failure and retry.** A failed initial reply-model call records the failed attempt and excludes its stimulus from active conversation history. The same turn ID and saved stimulus are reused on retry, with a new attempt ID. The stage applies the committed reply when a retry succeeds. [Turn pipeline](../server/turn.mjs) · [Attempt ledger](../server/behavior.mjs)
- **Affect & mood-congruent memory.** Persistent affect is a 6-axis `[0, 1]` vector (`joy`, `sadness`, `anger`, `anxiety`, `excitement`, `curiosity`). `admitFact()` records `affect_json` as the peak (furthest-from-baseline) 6-emotion state among the `affect_events` tied to its `sourceTurnIds`, ignoring Sleep's baseline reset and legacy 3-axis records (no usable record means no stamp); `searchMemories()` is one topic search (words, appraisal phrases and situation, meaning) whose score is multiplied by mood: `relevance × (1 + tilt × moodMatch) × (1 + 0.15 × salience)`, where `moodMatch` is the cosine between Steve's lean from resting now and the memory's, and `tilt` grows to `MOOD_TILT` (1) as his mood moves 0.5 from resting (see [D-006](DECISIONS.md)), and Whimsy + Stage Mood Demo consume affect strictly read-only. [Affect](../server/affect.mjs) · [Memory](../server/memory.mjs) · [Recall](../server/memory-recall.mjs) · [Stage Whimsy](../public/js/stage-whimsy.js)
- **Conversation names.** The reply's optional `title` is cleaned by `cleanConversationTitle` in `turn.mjs` and stored on the turn as `stm_turns.conversation_title`; `getConversationTitle` reads the latest unconsolidated one. A rename calls the Whimsy `score_conversation` action, which sets the phrase, picks a style from the reaction's group in `WHIMSY_GENRES_BY_FEELING`, and respects `chatAutoScore` ([D-009](DECISIONS.md)). [Turn pipeline](../server/turn.mjs) · [Memory](../server/memory.mjs) · [Whimsy runtime](../server/tools/runtime.mjs)
- **Tool activation.** Tools default to off. The runtime accepts `STEVE_TOOLS` values `on`, `1`, `true`, and `yes`, ignoring case and surrounding whitespace. Keep the disabled prompt and turn path unchanged. An authorized lookup can lead to two reply-model passes. The first announces the lookup and the second speaks the result. [Turn pipeline](../server/turn.mjs) · [Tool runtime](../server/tools/runtime.mjs)
- **Tool writes.** The gate stays synchronous and owns tool state writes through `_affect`. The coordinator performs authorized network reads after the gate returns. The boundary has in-memory tool state and no verbs for Steve's memory, dreams, or identity. [Gate](../server/tools/gate.mjs) · [Coordinator](../server/tools/coordinator.mjs) · [Boundary](../server/tools/steve-boundary.mjs)

## Claims and evidence

- The [original Dream Theater spec](../notes/dream-theater.md) describes one image per scene. The current implementation requests a wide and detail shot for each of four scenes and still handles older shows with a single image. Use the [image pipeline](../server/dream-show.mjs) for current behavior and the spec for the original design.
- The [tool handoff](../notes/handoff-2026-12-05-tools.md) records the first web-search integration. Check the [boundary](../server/tools/steve-boundary.mjs) and [coordinator](../server/tools/coordinator.mjs) before treating planned verbs in the [tool spec](../notes/steve-tools.md) as available.
