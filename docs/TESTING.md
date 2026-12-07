# Testing

Use Node.js 24 and install the locked dependencies with `npm ci`. Run `npm test` from the repository root. The integration tests need permission to bind localhost ports. [Package scripts](../package.json) · [Chat integration](../tests/chat-integration.test.mjs) · [Governance tests](../tests/governance-guards.test.mjs)

| Change | Focused check | What still needs a live check |
| --- | --- | --- |
| Chat or turn contracts | `node --test tests/chat-integration.test.mjs tests/streaming.test.mjs` | Provider account access and model output quality |
| Memory, imagination, or Dream Theater | `node --test tests/governance-guards.test.mjs tests/imagination.test.mjs tests/dream-show.test.mjs` | Live image quality, actual narration, and stage playback |
| Voice, cues, Whimsy, or stage controls | `node --test tests/voice.test.mjs tests/openai-voice.test.mjs tests/performance.test.mjs tests/cockpit.test.mjs tests/whimsy.test.mjs tests/tools-runtime.test.mjs` | GPU startup, sound, lip sync, Web Audio unlock, and visual timing in a browser |
| Agent documentation | `python3 tools/check_docs.py` and `git diff --check` | Whether each claim accurately reflects its source |

Tests that need app state use temporary workspaces. Keep provider fakes and synthetic fixtures out of Steve's actual `data/`. For provider checks, use a synthetic prompt and report precisely which API path ran. See [local-data rules](../AGENTS.md#house-rules) and [security boundaries](SECURITY.md).

## Recall rehearsal

Run `node --env-file=.env.local scripts/run-recall-rehearsal.mjs 3` for three live rounds of the name and subject-change cases. Each trial runs Steve's normal turn in a fresh temporary store seeded with synthetic facts. Each trial calls OpenAI for appraisal and composition. The report lists appraisal clues, the facts sent to composition, and whether the answer matched. The appraisal check can mark ambiguous wording for review. Compare repeated results before changing prompts or ranking. This setup exercises keyword recall and uses exact normalized answers, so use other checks for semantic ranking and open-ended dialogue. [Rehearsal script](../scripts/run-recall-rehearsal.mjs)

## Manual checks

For animation checks, interact with the in-app stage or use an ordinary browser. The in-app pane can appear frozen when idle. Reload for edits under `public/` and restart after edits under `server/`. On Windows, the launcher checks for an existing Steve process and restarts it. [Launcher](../Start%20Steve.bat)
