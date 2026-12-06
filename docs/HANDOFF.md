# Handoff

Start with the [agent instructions](../AGENTS.md). See also the [roadmap](../ROADMAP.md), [architecture](ARCHITECTURE.md), [decisions](DECISIONS.md), and [original handoffs](../notes/README.md).

## Current state

Last updated: 2026-12-05. Checkout `main` at `2d74433` with Step 4 of Steve's tools (cockpit YouTube IFrame music deck, boundary attestation card, and receipt undo) added in the working tree.

The agent docs use the base Manifold layout. The maintainer confirmed OpenAI clip voice is sufficient for chat. A custom VoxCPM2 voice is optional, and the maintainer can choose a reference later. The Vulkan engine and weights are installed on this Linux machine.

| Evidence | What it establishes |
| --- | --- |
| `npm test`, Node 24.22.3, this checkout, 2026-12-05 | 154 passed. Integration checks used isolated data and mocked providers. |
| Isolated browser preview, 2026-12-05 | The avatar leaned in during a held fake reply, then returned to reply delivery. The socket tests covered cleanup on a manual pose command and on normal completion. |
| [Recall rehearsal](TESTING.md#recall-rehearsal), 2026-12-05, `gpt-5.6-terra`, prompt `8e48ca3d6dfa2bcd` | 9/9 matched appraisal intent, sent the target fact, and answered correctly. Both name facts were sent in 6/6 name trials. The stale airplane memory was sent in 0/3 subject changes. The baseline uses keyword recall and exact normalized answers. |
| Live OpenAI samples from the setup session, 2026-12-05 | The configured chat model answered, the Dream Theater image generator returned a 1536×1024 PNG, and the clip voice returned a 2.2-second WAV. No dream was created for the check. |
| Local VoxCPM2 smoke test from the setup session, 2026-12-05 | AMD Radeon RX 7800 XT detected through Vulkan. The engine streamed 1.9 seconds of PCM using a temporary synthetic reference. |
| Local HTTP check after the setup restart, 2026-12-05 | Cockpit, stage, and avatar asset returned HTTP 200. The Dreams endpoint reported the local voice engine unavailable while the reference was missing. |

Full Dream Theater creation and stage playback in a browser remain unverified for this checkout. Recording new Dream Theater narration requires a ready local VoxCPM2 engine. The Vulkan smoke test used a synthetic reference.

## Optional follow-up

P1-01 applies if the maintainer chooses a custom voice. The [voice setup](../README.md#run-steve) describes how to enable it.

## Session log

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
