# Steve’s movement catalog audit

Reviewed 84 scripted cues by their authored body regions, movement directions, timing, and face shapes. The active catalog offers 64 cues. Idle, speaking styles, and base poses are outside the cue catalog.

Names describe what moves. A different reaction tag or a smaller version of the same visible action usually shares a cue. A distinctive direction, pose, or timing beat can justify a separate choice. For example, the double take snaps back, Look from side to side holds each glance, and Look aside and smirk turns to follow the eyes. The canonical Side-eye holds a glance against a slight head turn.

## Consolidated choices

| Active cue | Earlier cue IDs | What the active cue adds |
| --- | --- | --- |
| Smile | `small_smile` | A coordinated brow lift with the smile |
| Stifle a laugh | `held_laugh` | Pressed lips and shoulder motion |
| Quick surprise | `bright_eyes` | A timed lift and hold of the surprised face |
| Side-eye | `side_eye` | A slower gaze shift with a counterturn and glare |
| Lean forward and hold | `lean_in` | A clearer lean and a sustained listening posture |
| Head tilt with raised brows | `puzzled_tilt`, `inquisitive_tilt` | A larger tilt with a raised-brow hold |
| Two palm-down beats | `palm_down` | Two distinct strokes with synchronized head dips |
| One palm up | `open_palm`, `wait_a_second`, `go_on` | A clear one-handed turn with a head tilt and raised brows |
| Look down | `look_down` | The chin follows the gaze |
| Lift shoulders and hold | `shoulder_tense` | A longer hold with chest movement and a face cue |
| Tilt and smirk | `subtle_smirk` | A head tilt follows the one-sided smile |
| Lean in wide-eyed | `eager_lean` | A deeper lean with bright eyes |
| Sharp recoil | `little_recoil` | A more pronounced chest and shoulder jolt |
| Pull back with both hands up | `hands_up_surprise` | A fuller torso recoil and two arm beats |
| Two light nods | `tentative_nod` | The two nods read as the main action, with a lighter second beat |
| Press lips together | `nervous_lip_press` | A coordinated brow and shoulder beat |
| Look both ways with a tight smile | `fidgeting_glance` | Longer holds on each side and a readable smile |

These choices come from comparing authored tracks. Which version reads best at stream size is a visual judgment.

## Playback and compatibility

The cockpit and Steve’s prompt share the active catalog. Retained cues inherit the reaction tags of any duplicates they replace. Retired IDs keep their original definitions for old playback and direct Stream Deck commands. The active name and description can be changed independently of the ID.

The stage still schedules by occupied region. The canonical Side-eye uses gaze, head, and face. Quick surprise also uses face, so they play in sequence when requested together. This audit preserves those tracks and the scheduling rules.

## Verification

- The 44 automated tests passed. The playback test exercised every active cue through its authored regions and back to idle.
- All 84 cue IDs matched their previous motion definitions, timing, and default intensity. Every active cue’s referenced bone, face shape, and expression preset exists in `Steve.vrm`.
- An isolated Chrome stage confirmed 62 of 64 active cues and four retired Stream Deck commands during the first run. It skipped Quick surprise and Blink and flinch once. Both played four times each in a focused rerun, along with two Short nod plays.
