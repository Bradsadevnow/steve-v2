# Handoff: Steve's tools — the gate, web search, and the Tools tab (Dec 5, 2026)

Everything below is committed and pushed to `main`. All 150 tests pass. The feature is **off by default** (`STEVE_TOOLS` unset); with it off, Steve's running behaviour is unchanged.

This session gave Steve hands, built on a hardened governance gate first — a Node port of Brad's **Warden** boundary. The full design, with Brad's decisions, is in [steve-tools.md](steve-tools.md).

## What shipped this session

| Commit | What it did |
| --- | --- |
| `4200e01` | The tool gate: Warden kernel ported to Node (`server/tools/gate.mjs`) — compiler, the deny-by-default pipeline, trial-then-commit with footprint and aggregate invariants, policy, and Ed25519-signed holds. 28 tests. |
| `3e0b7f1` | Steve's boundary (`steve-boundary.mjs`: the `clock`, `web_search`, `youtube_lookup` and `music_*` verbs, `TOOLMETA`, verb effects), the destructive guard, and the coordinator (`coordinator.mjs`: freeze, budget, taint). |
| `211ada0` | Web search (`web-search.mjs`), the first edge explorer — OpenAI's `web_search` through the Responses API, fulfilled after the gate authorizes the read. |
| `6e29ee9` | Wired the gate into the live turn as a two-pass beat (`runtime.mjs` + `turn.mjs`), behind `STEVE_TOOLS`. |
| `392bf41` | The Tools cockpit tab: status, the Freeze kill switch, budget/deck, and a live receipts feed. |

## How it hangs together

- **The gate** (`gate.mjs`) is pure Warden, domain-agnostic, **synchronous**, one write path (`_affect`). The model emits one literal `NOMINATE what=… verb=… args=…` line; the gate greps it (never parses prose) and runs it through schema → what → verb-auth → args → bind → policy → precondition → hold → trial-on-a-copy → footprint → invariant → commit. Every attempt leaves a receipt.
- **Steve's boundary** (`steve-boundary.mjs`) is a plain-object ES module, not YAML — no parser dependency; the module is the source and the gate's compiler is the trust root. Memory, dreams and identity are out of scope by construction, so no verb can touch Steve's mind.
- **The coordinator** (`coordinator.mjs`) wraps the gate per turn: freeze (kill switch), per-turn and daily budget, and **taint** — a turn that read the public web can't read private data in the same turn, and the reverse. Taint is Steve's one addition over Warden. Authorized edge reads are fulfilled here, *after* the gate says yes (async I/O without breaking the sync write monopoly, because reads write no state).
- **The two-pass turn** (`runtime.mjs` + `turn.mjs`): `gateProposal` factors the reply-gating so both passes govern identically; `runFollowupPass` is the second beat. Steve announces the lookup, the tool runs in the gap, then a second model call speaks about what came back — framed as untrusted, not-from-Brad data. The answer is the committed turn; the announce is spoken but not kept. `PROMPT_LAYOUT_VERSION` 19 → 20.
- **The Tools tab** (`public/js/tools-panel.js`, `/api/tools` in `index.mjs`): reads `toolState` + `listToolReceipts`, posts the freeze toggle. Local-only. Receipts ride the existing `behavior_events` table (kind `tool`) — no new table.

## Verified

- Full suite 150/150 (faked GPT + web, temp workspaces, no real data, no spend).
- One **live** end-to-end run in a throwaway workspace (real key, real web, real `data/` untouched): the real Responses `web_search` shape parses; the real model emitted a valid nomination; the gate accepted it; the fetch ran; the second pass answered correctly. Behavior events landed `stimulus, appraisal, recall, composition, tool, gate, commit`.
- The Tools tab checked live in the cockpit after a restart: status, chips, and the Freeze toggle all round-trip.

## Still to build (each from [steve-tools.md](steve-tools.md))

- **Step 4 — music player:** the `music_*` verbs and deck exist and are gated; the cockpit-side YouTube IFrame player UI is not built. Interior writes; exercises undo.
- **Step 5 — YouTube taste:** `youtube_lookup` is a stub returning attributed empty data; no OAuth sign-in or taste profile yet.
- **HOLD / Approve panel:** the gate supports signed holds, but no verb needs one yet. Deferred until outward tools (Moltbook, Gmail, Drive) arrive. Leash and the door log likewise.
- **§9 later work** (Moltbook, MCP adapter, Gmail/Drive, autonomy, recursive boundaries) and **§10 red-teaming** — gated behind the outward tools, not before.

## Open thread: tuning

Flag-on live tuning is the natural next pass — how readily Steve reaches for a tool, how the announce reads, whether the follow-up prompt gives a clean spoken answer, and the budget/taint feel in practice. Nothing here is tuned against real use yet; the one live run was a smoke test, not a tuning session.
