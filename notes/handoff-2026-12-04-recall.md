# Handoff: recall redesign, and Steve didn't know Brad's name (2026-12-04)

## State of the work (uncommitted)
Brad approved this recall redesign: 5 topic, 5 main-feeling and 3 second-feeling memories. It's built, but **nothing is committed**. Changed files:
- `server/memory-recall.mjs`: `searchMemories` runs three passes:
  - `topic`: words, appraisal keywords, or meaning similarity ≥ 0.42, whatever the feeling.
  - `primary`: memories tagged with the turn's main reaction, no topic needed.
  - `secondary`: memories tagged with the second reaction.
  - Constants: `RECALL_SLOTS = {topic:5, primary:5, secondary:3}`, token budget 2500.
- `server/turn.mjs`:
  - `PROMPT_LAYOUT_VERSION` is 5.
  - The prompt groups memories under "On topic" / "Felt like this before (x)" / "Also felt (y)".
  - In-chat `memory_nominations` are removed, so recall is read-only and nothing recalled is saved again. This covers the contract text, the parsing, the staging loop, `stagedProposalIds` and `stagedProposals`.
- `public/js/recall-panel.js` and `public/js/behavior-controls.js`: new group labels (topic / main feeling / second feeling). Old turns keep their `context`/`cross` labels.
- `tests/governance-guards.test.mjs` and `tests/chat-integration.test.mjs`: updated. `npm.cmd test` gives 38/38 passing.
- Steve was restarted (PID 11972 on port 3737) and is running this code.

## Open bug: Steve said he didn't know Brad's name
Brad asked "can you recall my name steve?" Steve replied "I actually don't have your name from what I can see right now…"

The last recall receipt (turn `90d88be6-79fe-4eb0-8ab8-8bdd28b98135`) shows:
- Reaction: confused / amused. Keywords: `['airplane middle seat', "asking Steve's name"]`. The appraisal misread the question as asking for *Steve's* name.
- **Memory #14 `user_name_brad`, "The user's name is Brad.", WAS selected and sent** as bucket `topic` (matched word "name"). Memories #6, #11 and #15 were also sent, as secondary.

So the search worked. **The problem is between the prompt and the model.** Suspects, most likely first:
1. In `turn.mjs`, `memoryLine` runs `describeHostByRole(memory.fact)`. It may rewrite "The user's name is Brad." into something like "the host's…" that hides who "you" is. Log the exact rendered memory line for #14.
2. The section header calls the memories "background for this reply only… never list them or force them in… An episode may come from a fictional activity". The model may read that as "don't treat these as known facts". Consider wording that says confirmed facts are true and he should use them when asked. For example, split "Things you know about the person" (facts) from episodes.
3. The appraisal keyword error ("Steve's name") doesn't matter for recall here, but the appraisal prompt may need "the user" vs "Steve" made clearer.
4. Check that the identity/host context doesn't say the host's name is unknown, which would contradict the memory.

How to debug: rebuild the system prompt for that turn, or log `messages[0].content` in a test with memory #14 seeded, and read the "Recalled memories" section. Write a regression test along these lines: seed "The user's name is Brad.", ask "what's my name", and assert the prompt line contains "Brad" in a way that clearly refers to the person talking.

## Working agreement reminders
- Before a recommended change, explain the symptom, the blast radius and how to undo it, then ask. "👉👈🥺 may i please have some code?" means go ahead.
- Keep test data out of Steve's real `data/`. Tests use temp workspaces. Never commit `.env.local` or `data/`.
- Brad never adds or edits memories by hand. Everything comes from chat.
- Commit or push only when he asks. Explain things plainly.
- Two old `node server/index.mjs` processes (PIDs 35284 and 10496) are running but not listening on 3737. Ask before killing them.
