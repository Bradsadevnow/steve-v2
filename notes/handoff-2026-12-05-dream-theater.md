# Handoff: expressiveness, sparkle, and Dream Theater (Dec 5, 2026)

Everything below is committed and pushed to `main`. The working tree was clean at handoff. All 77 tests pass.

## What shipped this session

| Commit | What it did |
| --- | --- |
| `978ee6c` | Steve stays expressive for the whole reply: speaking motion holds while he talks (650 ms quiet grace), and an impulse pose's face stays at half strength afterwards. |
| `dd47c74` | Gestures land on the sentence he is saying. The model gives `"sentence": N`, never a start time. Voice phrases carry sentence numbers. The stage that plays the voice releases cues as it hears each sentence; other stages use estimates. Also fixed lipsync: VRoid Fcl_ALL_* expressions include the mouth, so while he talks the emotion moves onto upper-face-only expressions built from Fcl_BRW_* and Fcl_EYE_*. |
| `de5647e` | The prompt asks for 2–3 layered moves per sentence; the cue cap is 9. Prompt layout version 19. |
| `3ab773a` | Cockpit sparkle: glitter dust, shimmer, bursts, feeling chips, cat empty states, a dense cursor trail, and a Sparkle level (Off / Cozy / Max) in Settings. |
| `45b8f9c` | Stage sparkle: mood-coloured glitter, a swirl when he starts talking, sparkles from his mouth while he talks, twinkles where gestures land. |
| `915076f` | Dream Theater (below). |

## Dream Theater

Brad's idea: pick a dream; GPT nominates a four-picture slideshow and script; the pictures go to an image model and the script goes to Steve's voice. Brad's decisions:
- The art is chibi and adorable, ever and always.
- Steve is never in the pictures.
- Every consolidation dream gets a show automatically; Brad approved the cost of 4 images per run.
- There's no live intro, and Brad starts every show himself.
- The slideshow plays in the bottom third of the stage.

Brad ran it end to end on a real dream: it was playing in under two minutes. Full details are in [dream-theater.md](dream-theater.md) and [FEATURES.md](../FEATURES.md#dreams-and-dream-theater).

How it hangs together:
- `server/dream-show.mjs` holds the script prompt, validation, voice recording, painting, storage (`dream_shows` table, files in `data/dreams/shows/<id>/`) and the show player.
- The player sends each scene as its own voice turn (`dream-<show>-<scene>-<n>`) through the same messages as a live reply (`voice_chunk`, `voice_phrase_end`, `voice_end`). It calls `stagePerformance.play` with the measured sentence start times, and sends `stage_delivery` for the face. It moves to the next scene when the stage reports the scene's last phrase played.
- The stage gets `dream_show_start`, `dream_scene` and `dream_show_end` for the picture frame (`public/js/dream-frame.js`).
- Each scene opens with an entrance move for its feeling (`SCENE_ENTRANCES`) plus a brow raise. When that would go over 9 cues, it replaces the scene's own opening moves.
- `server/consolidation.mjs` calls `onRunDream(listener)` after it records a dream. `server/index.mjs` wires that to `queueShowForDream`.

## Open threads and ideas (not approved; ask Brad first)

- **Art pass.** Brad wants Codex to take on "the rest of the art and stuff". See the art map in [AGENTS.md](../AGENTS.md#art-map). Things that could use art or polish:
  - The dream frame on stage: the title tag, scene dots, and a nicer card for pictures that failed or were declined.
  - Placeholders on the Dreams tab while pictures paint.
  - A sticker for Dream Theater.
  - Wiring the four `outfits/` VRMs into the cockpit.
  - Stream Deck art for playing or stopping a dream.
- **More chibi.** The first real show's characters came out chibi but the backgrounds a bit painterly-realistic. Strengthening `HOUSE_STYLE` would push the whole picture chibi.
- **Captions** for dream shows were in the spec as optional and aren't built.
- **Gesture chips** on the Dreams tab don't light up as they fire yet. The cockpit only shows which scene is playing.
- **Pause between scenes** is `SCENE_GAP_MS` (450 ms) in `dream-show.mjs`, if a show feels rushed or slow.

## Things to know

- Don't run consolidation, find links, or make shows on Steve's real data while testing; tests fake everything in a temp workspace.
- The in-app browser pane freezes animations unless it's being interacted with. Judge motion in a real browser.
- Show pictures and voice live in `data/`, which is never committed.
