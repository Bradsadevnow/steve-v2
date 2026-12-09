# Handoff archive

Older session-log entries moved out of [the handoff](../HANDOFF.md).

### Session 4: 2026-12-05: Add an onstage listening beat

P2-01 adds a transient lean and steadier gaze to the idle motion after 700 ms of waiting. It follows the reply lifecycle and yields to manual control. Verified the movement with the real avatar and a synthetic delayed reply in the browser. Production dialogue and memory were outside the test fixture.

### Session 3: 2026-12-05: Keep provider errors in the turn trace

Initial reply-model failures now leave a failed attempt instead of an assistant message. The cockpit offers **Retry reply**, and the retry keeps the original turn and stimulus IDs. Isolated tests reproduced the erroneous commit before the change and verified one successful commit after retry, with no provider error in the next prompt. The full suite passed.

### Session 2: 2026-12-05: Voice controls, playback receipts, and recall rehearsal

Dream Theater uses local engine readiness to disable recording controls and keeps saved narration playable. The stage and server distinguish completed phrases from interruptions, and full Turn Details shows the recorded statuses. Added the synthetic recall rehearsal and ran three live rounds. The results gave no reason to change recall weights or prompts for these cases.

### Session 1: 2026-12-05: Adopt the documentation scheme

Added the documentation map, current handoff, architecture, decision ledger, test guide, boundary notes, and roadmap. Preserved the project notes and linked the new entry points from the agent instructions. Ran the full app suite and the Manifold documentation checker. The live provider and GPU results in Current state are carried over from the earlier setup session.
