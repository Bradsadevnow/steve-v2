# Deferred review findings

Initial review on December 2, 2026. These findings are parked while inference speed is investigated. No implementation is approved by this list. Severity from the initial review is less useful here than whether the symptom actually gets in Brad's way.

## Observed fenced reply

The eighth saved receipt, timestamp `2026-12-03T00:01:03.353Z` (December 2, 7:01 PM Eastern), contains truncated JSON after 512 completion tokens. It requested speaking, but the recorded gate result was FALLBACK to neutral. STM assistant turn 16 retained the malformed envelope as dialogue. The current parser salvages that exact receipt into speaking; old STM bubbles are not reparsed. The stored receipt does not establish which later stage command produced Active: annoyed.

The bubble label is the pose saved with that turn (`public/js/controls.js:226`). The Active label is current server stage state (`controls.js:189`). Mood is separate affect state.

## Items to revisit

Streaming implementation update: outer-fence stripping now preserves code examples inside a valid Collab reply. The rest of the malformed-envelope fallback item remains deferred, along with the other findings below.

| Item | Concrete behavior | Main source | Likely scope and tradeoff |
| --- | --- | --- | --- |
| Output boundary | A response truncated inside its string can still publish partial JSON. A fenced example inside a valid response can confuse wrapper stripping. | `server/llm.mjs:56`, `server/turn.mjs:177` | Parser and fallback changes; preserve intentional Collab code examples and ordinary prose. Historical memory cleanup would be a separate decision. |
| Full skeleton handoff | Switching an installed VRMA to procedural annoyed can blend upper-body joints while hips/legs restore abruptly. Installed clips also animate hip translation. | `public/js/vrm-runtime.js:9`, `:336` | Animation handoff changes; more transforms to blend and visual checks of both directions. |
| Stale load failure | A failed old clip request can stop a newer successful animation. Reproduced in memory against the runtime method. | `public/js/vrm-runtime.js:389` | Small request-generation guard and consistent fallback cleanup; check rapid manual changes. |
| Impulse timing | Laugh's server timer begins before the browser loads its clip. Slow loads or throttled rendering can shorten the visible animation. | `server/index.mjs:149`, `public/js/vrm-runtime.js:350`, `:577` | Preloading is simpler; coordinating playback completion touches the server/browser protocol and multiple-stage behavior. Measure cold-load impact first. |
| Envelope types | An object response becomes `[object Object]`; a nonnumeric affect delta can become NaN and stay broken on later turns. Reproduced in memory. | `server/turn.mjs:156`, `server/affect.mjs:46` | Small validation change; decide how to handle partially valid replies. |
| Concurrent turns | Two cockpit tabs/API clients can finish requests out of order and apply an older pose last. Sleep can capture a user turn while its reply is pending. | `server/index.mjs:333`, `server/turn.mjs:89`, `server/sleep.mjs:35` | Session sequencing and explicit manual-override policy; possibly unnecessary for normal single-operator use until observed. |
| Actual context budget | Pressure sums all unconsolidated dialogue, whereas inference uses 24 messages plus uncounted system/recall text. Recall admits zero-score items and bounds count rather than text size. | `server/turn.mjs:99`, `server/memory.mjs:242`, `:463` | Prompt budgeting can change what Steve remembers; measure actual prompt size before trimming. |
| Receipt history cost | Every brain snapshot synchronously scans all receipts. A chat builds snapshots for broadcast and HTTP response. | `server/memory.mjs:565`, `server/index.mjs:245` | Bounded receipt reads/index; currently small, so defer unless measured overhead grows. |

## Additional observations

- Stream/Collab currently reaches prompt assembly as explicit ON-AIR/OFF-AIR instructions. Anchors and continuity still describe a live-stream setting in both modes. Neither setting detects an actual broadcast.
- Server manual pose commands cancel the prior impulse timer correctly. Manual control is last-command-wins; it does not reserve control against an outstanding AI response.
- Speaking and excited are sticky looping VRMAs. Laughing is a one-shot returning to the previous sticky pose. The installed laugh clip is about 2.54 seconds versus a 2.6-second server timer.
- VFX has 160 particles maximum and eight shared textures. Materials are disposed on expiration, eviction, and disable. No obvious unbounded particle leak was found. Sprite/material allocation churn and per-frame morph work need profiling before optimization.
- Inference is non-streaming. Smaller configured token caps are raised to 1,536 in Stream and 2,400 in Collab. A cap is a ceiling, not a target; reducing it is not automatically a speedup and can truncate replies.
- The earlier review did not include visual browser playback. It used source inspection, read-only SQLite, saved receipts, animation asset metadata, and in-memory reproductions.
