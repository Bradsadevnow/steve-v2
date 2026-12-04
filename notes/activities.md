# Steve's activities

Open Conversation is the default. **Starters** sets up an opening format. **Chat** is where you draw, see the current card, and talk with Steve. Drawing gives Steve the first move. Typing directly sends your own message. End Round returns to Open Conversation and keeps chat history, memory, and mood. Switching tabs leaves the current run in place. Thinking is a saved preference independent of the activity and starts off by default. The stage's ON AIR sign is set dressing. Steve takes cues about broadcasting from the conversation.

**Ask a question** brings over the SSP Question Deck's 270 built-in questions and adds 30 more across Governance, Space, and Conspiracy Theories. The starting mix also uses Easy Openers and Absurd & Funny. **Defend a position** uses the original debate cards and test or shuffle order. **Manage Cards** edits the selected format. Changes apply on a new round. Switch the format or topic selection, then draw to start with the new setup. Draws keep the card, topic where applicable, bank revision, and activity context in the source trail. Questions and fictional bits are conversation context. Stated real-life details still go through memory review.

## Adding an activity

Register a definition in `server/activity-registry.mjs` with an ID, label, version, start handler, and any actions. A handler returns a context (summary, objective, rules, data) and private run state. The core conversation pipeline, identity, and stage use the same paths for every activity.

A future Stream Deck button can read the current context from `GET /api/activities`, then call `POST /api/activity` with one command:

- Start with `{ "activity_id": "premise_deck" }` for the repeatable test order. Include `"payload": { "order": "shuffle" }` on start for random draws without repeats within a cycle.
- Draw with `{ "action": "draw" }`.
- Introduce a challenge with `{ "action": "challenge", "payload": { "text": "..." } }`.
- End with `{ "end": true }`.

Include `expected_context_id` to prevent a button press based on an earlier context from changing a newer one.

## Source records and future metrics

- `activity_id` identifies the activity type. `activity_run_id` identifies one run from start to end. `activity_context_id` identifies the exact saved revision, including a draw or a challenge.
- A turn captures its context at the start. Both messages, the chat receipt, and the affect event point to that revision even if a new card is drawn before the reply finishes.
- Memory proposals, approved facts, dreams, identity revisions, and sleep receipts retain source turn IDs and activity references. A sleep cycle can cover several activities. A proposal with valid citations points to those turns. An uncited proposal records the whole batch with that scope made explicit.
- Activity history uses the same short-term memory as conversation. Sleep consolidates those records through the existing path. Old records have unknown activity and can still be read.
- For turn counts, token usage, or pose selection by activity, group chat receipts by activity type or run. To investigate an individual result, follow its context revision. For memory metrics, count source links separately from unique records because one memory can have several origins.

Chat receipts now include `promptVersion` for comparing rehearsals. It tracks the conversation brief, identity anchors, pose descriptions, output format, and instructions for the active activity. A new card, memory recall, or shift in mood does not create a new prompt version. The speaking brief lives in `server/prompts/conversation.md`.

Use **Save for training** to clear the active chat and keep a separate exchange with the original turns, their activity sources, and reply prompt versions. These are examples for later review, not learned facts. They can be read from `GET /api/training-exchanges`. **Bin exchange** clears the same working chat without creating that copy. Old receipt and memory references still have their source records. Neither button runs Sleep.

**Reset deck** starts a new deck run in the current draw order. It drops the current card and challenge and waits for the next draw. The shared chat stays in place.

Verified with a mock model and isolated storage. The tests exercise streaming, an activity change during a reply, consolidation across activities, and approving a proposal while retaining its sources. The live cockpit layout and Gemma's delivery still need a live check.
