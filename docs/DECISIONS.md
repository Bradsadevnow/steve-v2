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
