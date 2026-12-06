# Working on Steve v2

This is the guide for coding agents (Codex, Claude Code, anyone). Read it before changing anything. For what Steve does, read [FEATURES.md](FEATURES.md). For the latest state of the work, read the newest handoff in [notes/](notes/README.md).

## Who this is for

Steve is Brad's personal creative project: an AI co-host, a catgirl VTuber, streamed as a browser tab. It is not a production service. Brad is a self-taught AI engineer. Explain things plainly, skip enterprise ceremony, and don't add production-scale infrastructure he didn't ask for.

**Visual polish matters a lot.** Brad wants things to look impressive and cute: glitter, glow, motion, chibi. "It works" is not done if it looks plain.

## House rules

- **Ask before building.** For anything beyond a small fix, explain the benefit (what changes in the cockpit or onstage), the blast radius, and how to undo it, then wait for a go-ahead. Brad's greenlight phrase is "👉👈🥺 may i please have some code?" ([working agreement](notes/working-agreement.md)).
- **Steve's mind is sacred.** Never write to Steve's real data in `data/` as a test. Read the real database only read-only. Don't press Consolidate, Find links, or Make a show on his real data yourself, and don't restore snapshots, unless Brad asks. Brad never hand-edits Steve's memories: they come only from chat and review.
- **Keep secrets and data out of Git.** `data/` and `.env.local` are ignored and stay that way.
- **Voice consent.** `data/voices/steve_friend_ref.wav` may be a friend's real voice. Use it only with that person's consent. Steve's own voice reference is `data/voices/steve_catgirl_ref.wav`.
- **Commit or push only when Brad asks.**
- **Original art only.** Steve and his world are original. Don't copy existing characters, games, or brands.

## Run and test

- Node.js 24. `npm ci`, then `npm start`, or `Start Steve.bat` on Windows. Server: `http://127.0.0.1:3737`. Cockpit: `/controls`. Stage: `/stage`.
- Restart a running Steve on Windows (PowerShell):
  `$p=(Get-NetTCPConnection -LocalPort 3737 -State Listen).OwningProcess; Stop-Process -Id $p -Confirm:$false; Start-Process "Start Steve.bat" -WindowStyle Hidden`
- Static files (`public/`) only need a browser reload. Server files (`server/`) need a restart.
- `npm test` runs every test (150 at the last count). Tests copy `server/` into a temp workspace and fake GPT, images and voice, so they never touch real data or spend API money. Keep new tests that way.

## Where things live

| Area | Files |
| --- | --- |
| Turn pipeline and prompt | `server/turn.mjs` (bump `PROMPT_LAYOUT_VERSION` when the prompt layout changes), `server/appraisal.mjs`, `server/llm.mjs` |
| Gestures | `server/reactions.mjs` (catalog, `governedCues`, `scheduleCues`), `server/independent-cues.mjs`, `server/stage-performance.mjs`, `public/js/cue-timeline.js` |
| Voice | `server/voice-engine.mjs` (local VoxCPM2), `server/voice-stream.mjs`, `public/js/stage-voice.js`, `public/js/lip-sync.js` |
| Stage | `public/stage.html`, `public/js/stage.js`, `public/js/vrm-runtime.js`, `public/js/speaking-motion.js`, `public/js/vfx-layer.js` |
| Memory and identity | `server/memory.mjs` (schema), `server/memory-recall.mjs`, `server/memory-links.mjs`, `server/consolidation.mjs`, `server/memory-snapshots.mjs` |
| Dreams and Dream Theater | `server/consolidation.mjs` (writes dreams), `server/dream-show.mjs`, `public/js/dream-controls.js`, `public/js/dream-frame.js`, [spec](notes/dream-theater.md) |
| Cockpit | `public/controls.html`, `public/js/controls.js`, `public/css/cockpit.css`, one module per panel in `public/js/` |
| Tools (Steve's hands) | `server/tools/` (`gate.mjs` kernel, `steve-boundary.mjs` boundary+verbs, `destructive-guard.mjs`, `coordinator.mjs`, `web-search.mjs`, `runtime.mjs`), wired into `server/turn.mjs`; cockpit `public/js/tools-panel.js` + `/api/tools` in `server/index.mjs`. Spec: [notes/steve-tools.md](notes/steve-tools.md). All behind `STEVE_TOOLS` (off by default). |
| Sparkle | `public/js/sparkle.js` (cockpit), `public/js/vfx-layer.js` (stage particles) |

## Art map

| Art | Where | Notes |
| --- | --- | --- |
| Steve's avatar | `Steve.vrm` (root), served as `/assets/Steve.vrm`; source `model.vroid`; backup `Steve_original_backup.vrm` | VRoid model. Expressions use Fcl_* morphs; the stage builds upper-face-only variants (Fcl_BRW_*, Fcl_EYE_*) so emotion never fights lipsync. Keep those morph names if the model is re-exported. |
| Outfits | `outfits/*.vrm` (Classic, Crimson Boss, Midnight Neon, Pastel Lavender) | Alternate VRMs, not wired into the cockpit yet. |
| Stage room | `blender/hostage_studio.blend` → `public/models/hostage_studio.glb` | Loaded by `vrm-runtime.js`. Export as GLB to the same path. |
| Animations | `public/animations/*.vrma` | See [public/animations/README.md](public/animations/README.md) for drop-in clips. |
| Cockpit stickers and labels | `public/assets/*.png`, sticker classes in `public/css/cockpit.css` | Nav buttons are sticker images. `Glittery Kawaii Cat “Steve” Sticker.png` in the root is the source sticker. |
| Stream Deck | `content/stream-deck/` | Button art and labels. |
| Dream pictures | Generated into `data/dreams/shows/<id>/scene-N.png` | Style is the `HOUSE_STYLE` constant in `server/dream-show.mjs`: chibi and adorable, ever and always. Image model is `DREAM_IMAGE_MODEL`. |
| Dream frame on stage | `public/js/dream-frame.js` (its CSS is inside the module) | Bottom-third slideshow: border in the scene's feeling colour, crossfade, drift, star bursts. |
| Feeling colours | `[data-feeling]` rules in `public/css/cockpit.css`, `FEELING_COLORS` in `dream-frame.js`, `MOOD_COLORS` in `vfx-layer.js` | Keep these in step when changing the palette. |

## Gotchas

- The in-app browser pane only runs animation frames while it's being interacted with, so canvas and CSS animations can look frozen there. Check visuals in a real browser before deciding something is broken.
- Gestures are anchored to sentences (`"sentence": N`), never to start times. The stage releases them as it hears each sentence. Keep that contract when touching cues or voice.
- A reply carries at most 9 cues (`MAX_PERFORMANCE_CUES`). Dream scenes share the same limit, including their entrance beat.
- Everything a show needs to perform (voice, gestures, face) goes through the same path as a chat reply. Prefer reusing that path over building a parallel one.
- Tools are **off unless `STEVE_TOOLS` is set**, and only act in a Brad-started turn. With the flag off, `turn.mjs` leaves the prompt and turn byte-identical to before — keep it that way. When a reply carries a nomination, the turn runs a **second model pass** (announce → tool in the gap → speak the result), so edits near the reply/commit path must not assume one model call. With the flag **on**, a `web_search` makes a real network call and spends tokens.
- The tool **gate (`gate.mjs`) is synchronous and must stay so** — it's a port of Warden's tested kernel, with a single write path (`_affect`). Async I/O (the web fetch) happens in the coordinator *after* the gate authorizes a read; reads write no canonical state, so the write monopoly holds. Steve's tool state (the music deck) is in-memory for now and is **not** his mind — memory, dreams and identity are out of the boundary's scope by construction, so no verb can reach them.
