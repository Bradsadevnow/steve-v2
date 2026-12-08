# Decisions

Append a new entry when a consequential choice changes. Keep the original decision and mark it superseded. Record the source of an inherited choice and leave its date or rationale unknown when there is no evidence for it.

## D-001 Reuse chat delivery for Dream Theater (2026-12-05, status: accepted, inherited)

**Context.** A show needs its voice, gestures, and facial delivery to line up with audible sentences. The [original Dream Theater spec](../notes/dream-theater.md) records the shared performance path.

**Decision.** Feed pre-recorded scenes into the live chat voice and cue delivery path. Keep the sentence anchors and shared cue limit in [Architecture](ARCHITECTURE.md).

**Consequence.** Changes to voice or cue events may affect both chat and Dream Theater.

## D-002 Keep tool authority in the gate (2026-12-05, status: accepted, inherited)

**Context.** Steve's tools need to evaluate model nominations and perform an authorized read without giving the model a write path. The [tool spec](../notes/steve-tools.md) and [tool handoff](../notes/handoff-2026-12-05-tools.md) record the design.

**Decision.** Use the synchronous Warden gate for authorization and tool state writes. The coordinator performs network I/O after authorization. Steve's memory, identity, and dreams sit outside the tool boundary.

**Consequence.** A new verb must fit the boundary, and a new external read must preserve the gate's synchronous write contract. [Current contracts](ARCHITECTURE.md#contracts-to-preserve)

## D-003 Use Manifold's base documentation scheme (2026-12-05, status: accepted)

**Context.** The maintainer asked to adopt Manifold's schema selectively and prioritize verified facts. Steve already has dated handoffs and subsystem specs with useful provenance.

**Decision.** Use one agent entry point, a rewritten current handoff, numbered decisions, stable roadmap IDs, a documentation map with update triggers, and a local checker. Preserve the original notes and link to them where they support a claim.

**Consequence.** Current architecture can change as the code changes. Earlier notes retain the date and context of their claims. The [documentation map](README.md) defines the files maintained in this fork.

## D-004 Expand persistent affect to 6 independent emotive parameters (2026-12-06, status: accepted)

**Context.** The 3-axis model (`valence`, `arousal`, `irritation`) collapsed distinct reactions (`curious`, `confused`, `nervous`) onto `arousal` and could not represent mixed emotions cleanly.

**Decision.** Replace the 3 axes with 6 independent `[0, 1]` parameters (`joy`, `sadness`, `anger`, `anxiety`, `excitement`, `curiosity`) across `server/affect.mjs`, `reactions.mjs`, `appraisal.mjs`, `turn.mjs`, `ltm_facts.affect_json` (capturing source-turn `affect_events`), bounded mood-congruent recall ranking, 6-emotion UI meters/sliders, idle/facial/pupil motion, and read-only Whimsy modulation.

**Consequence.** Reaction families map cleanly without overriding semantic recall; legacy `ltm_facts` rows without `affect_json` receive `0` emotional bonus.

## D-005 Consolidate live stage, Whimsy, and Move library onto Stage tab (2026-12-06, status: accepted)

**Context.** Stage appearance settings lived in **Settings**, Whimsy bed music lived in Chat’s sidebar, and the Move library split into a side preview card.

**Decision.** Rename **Reactions** to **Stage** (preserving `data-view="reactions"`), move stage controls and Whimsy bed music there, fold Move library controls into an inline **Selected Move Dock**, and trigger the `/stage` Mood demo dialog from the **Stage** header.

**Consequence.** Live show controls sit in one place while keeping Chat focused on conversation and the YouTube Music Deck.

## D-006 Mood tints all recall instead of running separate feeling searches (2026-12-08, status: accepted)

**Context.** Recall ran a topic search plus two searches that matched the appraisal's reaction labels, so feeling was a separate lane of up to 8 memories that needed no topic at all, and Steve's own 6-emotion mood only nudged ties. Brad wanted his emotional state to shape the whole recall.

**Decision.** One search in `server/memory-recall.mjs`: only memories with a topic match are candidates; their topic score is multiplied by how closely the memory's lean from resting matches Steve's lean now, scaled by how far he is from resting (up to ×2 when strongly moved, ×1 at rest), with a small bonus for memories saved in a big feeling. Up to 8 by score plus 2 by approved links. The search text adds the end of Steve's last reply; the appraisal's situation joins its search phrases. Each recalled memory tells the model how Steve felt then.

**Consequence.** Mood can no longer bring up an unrelated memory, and the appraisal's reactions drive only the stage reaction and affect. Dreams' callback search gets the tint automatically from the dreamed turns' mood. Older turn traces keep their feeling buckets in the cockpit. `MOOD_TILT` and `STRONG_MOOD` are the tuning knobs.
