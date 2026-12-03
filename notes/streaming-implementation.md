# Streaming and Collab thinking

Status recorded December 3, 2026. Brad approved this work after reviewing the inference measurements and tradeoff. Implementation is complete; visual browser inspection remains outstanding because computer/browser access was unavailable.

## Behavior

- Both cockpit modes stream the dialogue string. JSON envelope syntax stays out of the live preview. The existing final gate still controls saved dialogue and stage commands.
- Stream forces thinking off. Collab has a saved Thinking checkbox, defaulting on when no preference exists. Thinking-enabled requests allow up to 120 seconds; fast requests retain 45 seconds. Token caps are unchanged.
- Collab thinking appears in an expandable panel. The latest completed thinking is restored from its receipt on reload. Receipts store `reasoningText`, `enableThinking`, and `finishReason` for later features. Thought text is not added to conversation STM or used to command the stage.
- `/api/chat` accepts `stream: true` for SSE events: `thinking` carries a delta, `dialogue` carries the decoded preview, `done` carries the committed result and brain snapshot, and `error` reports unexpected failures. Existing JSON clients and sleep consolidation remain supported.
- Closing the client connection cancels unfinished model work. Interrupted streams do not become completed assistant replies. The submitted user message may remain in STM without an assistant reply.
- Outer-fence stripping was corrected to preserve fenced code examples inside Collab replies. Other parked findings remain deferred.

Scope: model client, governed turn, chat endpoint, config preference, cockpit HTML/JS, two streaming helpers, and tests. No new dependencies, memory migrations, stage animation edits, or synthetic conversations in real memory. Unrelated Blender/studio asset and voice work was left alone.

## Verification

`npm.cmd test` passes five tests with coverage for split UTF-8/SSE events, incremental JSON escapes, embedded code fences, cockpit handlers, saved thinking preferences, legacy JSON responses, commit timing, interrupted streams, and cancellation. API integration tests use temporary servers and memory stores. UI-handler tests use a minimal DOM fixture and do not check visual layout.

Three real Gemma requests through an isolated copy of the updated HTTP server all returned ACCEPT with valid poses:

| Mode | First dialogue event | Entire request | Thinking behavior |
| --- | --- | --- | --- |
| Stream | 0.28 s | 1.33 s | Forced off even when requested on |
| Collab thinking on | 4.40 s | 6.85 s | First thinking event at 0.28 s; 1,470 reasoning characters captured |
| Collab thinking off | 0.35 s | 1.92 s | No reasoning text |

These are HTTP event timings, not browser paint measurements. Browser access host and native computer access were unavailable. Syntax and diff whitespace checks passed. All real-model test memory writes went to temporary copies.

## Use and rollback

Start or restart Steve and refresh the cockpit. Select Collab to see Thinking. Expand Steve's thinking to inspect the latest thought stream. Stage poses still commit at the end of the response.

Rollback requires reverting the implementation files together, with no data migration. The extra config key and receipt fields can remain unused. Future behaviors driven by thinking are not implemented yet; the stored text and progress callback provide a starting point.
