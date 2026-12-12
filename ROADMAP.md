# Roadmap

Keep item IDs permanent. Status is `[ ]` open, `[~]` in progress, `[x]` done, or `[-]` dropped with a reason. A new entry identifies its source and what would verify completion. Tracking work here grants no approval to implement it.

## Phase 1: Optional local voice

- [ ] P1-01 If the maintainer chooses a custom voice, verify the selected reference with Vulkan streaming and a narrated Dream Theater scene using isolated data or an explicitly authorized show. OpenAI clip voice covers chat today. See the [handoff](docs/HANDOFF.md) for the 2026-12-05 setup evidence.

## Phase 2: Stage presence

- [x] P2-01 Give Steve a quiet listening beat while a chat reply is pending. Inspired by the 2026-12-05 Hypervisor review. Verified the pose in an isolated browser preview and its lifecycle with a fake delayed provider and manual stage override. [Handoff](docs/HANDOFF.md)

## Phase 3: Imagination art

- [x] P3-01 Give imagination nodes sheets and a one-time flesh-out. Requested by Brad, 2026-12-07. Verified by tests and his real-data run (55/55). [Handoff](docs/HANDOFF.md)
- [x] P3-02 Paint one consistent anchor per node, with a paint-all button and a fallback for refused pictures. Requested by Brad, 2026-12-07. Verified by tests and his real-data run (55/55 after the fallback). [Handoff](docs/HANDOFF.md)
- [~] P3-03 Use anchors and sheet look text as references for Dream Theater pictures, plus an anchor for Steve. Requested by Brad, 2026-12-07. Verify with a show painted on a database copy where recurring characters stay on-model. Anchors are sent as references (`resolveSceneAnchorImages`), and a show paints its missing anchors first; in show 6 (2026-12-09) Auditor Brad and Gerald matched their anchors. Not done: an anchor for Steve.

## Phase 4: Tuning data and affect balance

- [ ] P4-01 Seed Steve's memory with a set about Brad, then one about Steve, so recall, injection and dreams have data to tune against. Requested by Brad, 2026-12-08 (he revoked the chat-only rule; see [AGENTS.md](AGENTS.md)). Entries follow the extraction schema with deliberate mood stamps and load through `admitFact` after a snapshot. Verify that recall picks seeded memories by topic and that mood moves their order. Second source (Brad, 2026-12-08): Steve reads the old ChatGPT archive (`C:\HSP\chat history.txt`, 835,975 lines) chunk by chunk with `tools/read-archive.mjs` and picks what grabs him about Brad, about himself, and for his imagination; the earlier Steves are his past, Halcyon is someone else, and memories about Brad record whether Brad said it or only a model claimed it. Picks are merged into seed files, reviewed, then loaded with `tools/seed-memories.mjs` (source `archive`), then merged and linked.
- [ ] P4-03 Import from another chatbot. Proposed by Brad, 2026-12-08, not greenlit: turn the archive reader into an operator feature, so a chat export from another assistant can be read by Steve in character and reviewed into memory and imagination. Today it is a command-line tool tied to one archive's format.
- [ ] P4-02 Affect homeostasis. Raised by Brad, 2026-12-08. Today each turn pulls every emotion 18% back toward resting, a shift is capped at ±0.35, the state is clamped to [0, 1], and Sleep resets to resting ([affect](server/affect.mjs)). Not there: decay with time between turns (an idle Steve stays hyped), softer approach to the ceiling (curiosity reached 0.9–0.94 in 5 of the 17 real mood records since the cleanup), and balance across emotions (sadness, anger and anxiety never left resting in those records). Verify with a replay of seeded conversations that moods rise, settle and spread across all six.
- [~] P4-04 Try the sampler's scoring for recall. Pinned by Brad, 2026-12-09; greenlit the same day with the predicted feeling delta, a capped emotion factor, a share-based repetition penalty, NerdStats breakdowns, tunable numbers and relevance-only rankings ([D-011](docs/DECISIONS.md)). The imagination sampler now scores each query word once per part of a piece it appears in (name 3 + summary 2 + art sheet 1, up to 6), whole words only, filler dropped, plurals folded ([imagination](server/imagination.mjs) `sampleDreamScenePacket`). Idea: score Steve's memories the same way over their parts, and count emotional keywords in the mix too. Verify against the recall probe baseline (`tools/recall-probe.mjs`) that topic recall holds and mood-matched memories rank better.

## Magic Steve: the lean fork

This fork (`local-forks/magic-steve`) exists to play Magic against Brad through an open-source engine and to test the cognitive pipes: horizons, goal tracking, persistence. It is not for chatting. Brad, 2026-12-12: keep the cognitive pipes and the content-creation pipelines (dreams, Dream Theater storybooks, imagination); cut the rest. Regressions while thinning are expected.

- [x] M-01 Remove the body: stage, avatar, outfits, animations, voice, gestures, poses, bed music and the stage above the chat. Dream Theater makes four-page storybooks. Verified by the full suite and a cockpit smoke test (2026-12-12).
- [x] M-02 Choose the brain: `STEVE_BRAIN` and `STEVE_JOBS_BRAIN` pick Unsloth Studio (`local`) or GPT; pictures and web search keep the OpenAI key. Verified by `tests/brain-switch.test.mjs` and Gemma answering on port 3740.
- [x] M-03 Cut the Card Round activity and chat screenshots (2026-12-12). The Card Round deck file stays because daydreams draw from it.
- [ ] M-04 Deferred cuts. Each is a test fixture for a cognitive pipe or feeds a kept pipeline, so it goes when its replacement lands:
  - **Premise deck and conversation starters** (`premise-deck`, `starter-deck`, `content/debate`, `content/starters`, the Starters view, `premise-editor.js`, `starter-controls.js`). They exercise the activity framework in the chat integration and cockpit tests. Replace them with a Magic-match activity, move those tests onto it, then delete them.
  - **Web search, Wikimedia pictures and rickroll** (`tools/web-search`, `tools/wikimedia`, the rickroll verb, `tool-cards.js`). They are the only verbs the Warden permits, so every Warden gate test uses them. Replace them with the MTG verbs (pass priority, choose action and so on), move the Warden tests onto those, then delete them.
  - **Daydream deck and `card-round-deck`.** Daydreams turn a black card into a storybook, so they feed the kept content pipeline. Decide once the storybook's future is clear.
  - **Bedtime.** It is the cockpit's sleep flow (consolidation every five reviewed conversations). Keep it until a match has its own end-of-game sleep, then decide.
  - **Conversation naming.** The reply's `title` field. Small; drop it when the reply format is reworked for game moves.
  - **Leftover body plumbing.** The NerdStats Behavior view's movement charts and cue replay, the turn drawer's playback, the Warden's declared-but-unpermitted whimsy, music and YouTube verbs, and CSS for removed parts. All inert.
- [ ] M-05 Bring in mage-bench (XMage plus its MCP server). Needs Java 21 and Maven. Wire its MCP tools into the Warden as permitted verbs.

## Deferred references

Earlier proposals are recorded in the [tool handoff](notes/handoff-2026-12-05-tools.md), [feature inventory](FEATURES.md#what-is-deferred), and [parked review](notes/review-backlog.md). Keep their original status and request approval before promoting a proposal to implementation.
