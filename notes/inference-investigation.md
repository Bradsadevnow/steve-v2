# Inference investigation

Initial investigation measured December 2, 2026, without runtime or saved-setting changes. The main opportunity was to ask Gemma to skip its extra thinking output for quick dialogue. Optimizing Steve's local JavaScript is unlikely to noticeably improve the measured wait. Brad subsequently approved streaming and Collab thinking controls; see [the implementation record](streaming-implementation.md). Recommendations below describe the earlier measurement phase.

## Results

| Test | Current request behavior | Thinking disabled for that request | Improvement |
| --- | --- | --- | --- |
| Stream cereal joke, median of 3 runs per condition | 5.40 s | 1.31 s | About 4.1 times faster; 76% less waiting |
| Stream hoodie comeback, 1 run per condition | 6.00 s | 1.36 s | About 4.4 times faster |
| Collab animation-design question, 1 run per condition | 6.76 s | 2.39 s | About 2.8 times faster |

Repeated joke timings were 5.30–5.48 seconds with the current behavior and 1.26–1.59 seconds with thinking disabled. All 14 inference requests in this investigation returned parseable proposals and ended with `finish_reason: stop`. This small sample establishes a useful latency difference, not equivalent answer quality across every task.

Steve's local turn work, with inference replaced by a fixed in-memory completion, took a median 10.80 ms over 20 warm runs, maximum 12.79 ms. This included prompt assembly, temporary SQLite writes, parsing, a temporary receipt append, and two brain snapshot serializations. Median time before calling inference was 3.11 ms. Initial separate probes were 11.83–38.78 ms. These measurements exclude browser rendering, WebSocket delivery, and real OneDrive data-write behavior because the test store lived in a temporary local directory.

## What causes the wait

The API returns `reasoning_content` alongside its final `content`. The initial Stream request produced 1,365 characters of reasoning and only 297 characters of final content; Collab produced 1,215 and 320 respectively. Steve reads only `content` in `server/llm.mjs:167`, but waits for the whole non-streaming request before receiving it.

The locally served OpenAPI schema at `http://127.0.0.1:8888/openapi.json` explicitly supports a top-level `enable_thinking` boolean. Sending `enable_thinking: false` on individual benchmark requests eliminated the reasoning field's text without changing saved Unsloth configuration. The repeat joke requests generated 459–473 completion tokens normally and 98–99 with thinking disabled, while final response sizes were comparable.

The server's `usage.completion_tokens_details.reasoning_tokens` reported zero even when `reasoning_content` contained substantial text. Do not use that field alone to conclude thinking is absent. No exact reasoning-token count was measured.

[Google's Gemma thinking documentation](https://github.com/google-gemma/docs/blob/main/docs/get-started/capabilities/thinking.md) describes the model's optional thinking mode. The exact request parameter used here was verified against this machine's Unsloth schema and actual responses.

## Streaming comparison

One streamed run per condition, using the same Stream prompt:

| Milestone | Current default thinking | Thinking disabled |
| --- | --- | --- |
| First reasoning chunk | 0.29 s | None |
| First final-content chunk, which may still be JSON syntax | 3.10 s | 0.21 s |
| Complete response string observed inside the envelope | 3.64 s | 0.31 s |
| Entire request finished | 4.37 s | 1.01 s |

Streaming can improve when text starts appearing; it does not remove the generation work. A complete response string is not yet a validated whole proposal. Implementing streaming safely would require incremental envelope handling, cockpit updates, and a decision about when the stage pose is committed. That is a larger change than a request flag, and is not the first recommendation.

## Method and limits

- Model: `gemma-4-E4B-it-GGUF`, reported Q4_K_M, already loaded in Unsloth at `127.0.0.1:8888`.
- Steve's HTTP server was not listening on port 3737. No end-to-end cockpit timing was measured.
- Copied server modules and backed up SQLite to a temporary directory. Copied identity and configuration for realistic prompts, disabling autoSleep only in temporary copies.
- Captured the actual request assembled by `runGovernedTurn` with the current 16-message conversation plus a synthetic user turn. Both modes sent 18 messages including the system message. Existing historical content, including the old malformed reply, remained in the test context.
- System text: 2,285 characters in Stream and 2,398 in Collab. History plus test user message: 2,487 characters for the initial prompt. API prompt counts were approximately 1,270–1,310 tokens across cases.
- Used saved temperature 0.7 and original mode-specific caps (1,536 Stream; 2,400 Collab). Paired comparisons requested seed 42, but repeated outputs still differed; this was not deterministic replay.
- Ran requests serially and alternated comparison order across cases/repeats. No model unload, reload, persistent inference setting change, or intentional cold-cache reset.
- API cache counters reported zero; that does not prove the backend performed no internal reuse. Timings are observed wall-clock request times, not separate prefill/decode instrumentation.
- 14 real completions total: 2 initial baselines, 6 comparisons across 3 prompts, 2 streaming comparisons, and 4 additional repeated-joke measurements. Local overhead used 21 mocked turns, excluding the first from its summary.
- Checked hashes of runtime turn/LLM code, saved LLM configuration, identity files, and original receipts before/after; unchanged. All benchmark STM/affect writes were directed to temporary copies.
- Test harnesses are under the temporary directory `C:/Users/bradl/AppData/Local/Temp/steve-inference-XVAsTm`. Raw reasoning stays out of these project notes. The sanitized measurements are in [the results file](measurements/2026-12-02-inference.json).

## Recommendation and blast radius

Discuss a Stream-only fast path first: explicitly send `enable_thinking: false` for interactive Stream turns, while leaving Collab and sleep consolidation at their current behavior. An explicit Collab speed toggle could be a later decision if Brad wants the same tradeoff there.

- Expected benefit: the measured short Stream replies arrived about four times faster.
- Scope: pass an optional request setting from `server/turn.mjs` through `server/llm.mjs`. No stage, animation, memory schema, prompt rewrite, or browser streaming work is needed for the basic mode-specific version.
- Tradeoff: skipping extra reasoning can change jokes, pose choices, remembered-fact nominations, and correctness on difficult questions. Parseable output is not proof of equal quality. Keeping Collab unchanged limits this tradeoff to live banter.
- Compatibility: this is a documented Unsloth extension on the current local server, not a portable guarantee for every OpenAI-compatible provider.
- Rollback: remove the mode-specific parameter and return to the current request body; no stored-data migration.
- Worth doing: likely yes for live banter, subject to Brad's approval and a small real conversational quality check. It is not implemented.

Do not start with prompt compression, lower token caps, receipt indexing, or streaming infrastructure. The current prompt is modest and local overhead is small. The sampled completions fit under the existing caps; simply lowering those caps is more likely to cut off a reply than make a naturally finished reply faster. Revisit the parked review items when they have a concrete benefit.
