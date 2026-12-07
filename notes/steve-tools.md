# Steve's tools: spec

Steve gets hands. He can look things up on the web, learn Brad's music taste from YouTube, and play music. He acts through **one gate, a Warden boundary instance**, so giving him more tools later (Moltbook, Gmail, Drive, autonomy) is a change to a declaration, not a new round of safety work.

Status (2026-12-07): **trimmed to web search and the rickroll, wired live behind `STEVE_TOOLS` (off by default).** Brad decided Steve only needs web search, plus a rate-limited rickroll because it is funny. The boundary permits just `web_search` (with an optional `image` arg that fetches a free Wikimedia Commons picture Steve sees in low detail) and `rickroll` (no args, one fixed song, a one-hour cooldown in the coordinator). The music, Whimsy, YouTube and clock verbs stay declared with `permitted: false`; the cockpit YouTube music deck is gone, and Brad's Whimsy controls on Stage bypass the gate. Tool uses show as cards under Steve's replies; Freeze and the budget live in Settings; attestation and receipts with Undo stay in NerdStats. Still in and tested from before: the Warden kernel port, the destructive guard, the coordinator (freeze, budget, taint), and the two-pass turn. Live-verified on a throwaway copy: a search with a picture end to end, and a rickroll (YouTube would not embed the official video in the in-app browser, so a link fallback sits under the player). The sections below describe the original, larger plan.

## Where this comes from

Brad has four projects that circle the same idea. Warden is the general form; the other three are instances of it:

- **Warden** (`~/warden`) — "a deny-by-default governance gate for LLM agents." The model never acts: it emits one literal `NOMINATE` line, the gate adjudicates it through an ordered pipeline, and every attempt (refusals included) leaves a receipt. Its `ARCHITECTURE.md` names it the primitive the others instantiate. 174 deterministic tests, a live demo, a signature-based human approval device. **This spec is Steve as a Warden boundary.**
- **Halcyon** (Synthetic Cortex Runtime) — the same propose/dispose/receipt spine, with a health governor (the circuit breaker).
- **runtime_swarm_stack** — the same gate with a per-turn envelope and clean "how does this proposal differ from what was asked" deltas.
- **Chelys Security** — the same gate at a hostile boundary, which contributes the one idea Warden doesn't need but Steve does: **the edge is dangerous because of what it reads, not only what it writes.**

Steve's tools are Warden, instantiated for a chat VTuber, with one honest extension (taint) for the fact that Steve reads the open internet.

## Brad's decisions so far

- **Not autonomous yet.** Steve uses tools only during turns Brad starts. Autonomy comes later, on the same gate.
- **YouTube first**, so Steve learns Brad's music taste and can play music.
- **Web search** next, to mess around with together.
- **Moltbook later.** Brad will let Steve go explore it.
- **Harden him first.** The gate comes before any tool.
- **One approver: Brad.** As in Warden, the acting agent can never approve its own action; here the only human is Brad.

## What changes for Brad

- In chat, Steve can say "hold on, let me look that up", then come back with what he found. Same for "what's my vibe lately?" or "put something on".
- A new **Tools** tab in the cockpit:
  - every tool, with an on/off switch, and the Leash dial;
  - the **boundary attestation** (the first receipt): exactly what Steve can and cannot cause, in plain language, generated from the declaration;
  - approval cards for held actions, showing the exact action and signed on Brad's device;
  - a receipt log of every attempt, accepts and refusals alike, each with what Steve said (verbatim) and why the gate decided as it did;
  - the door log of anything turned away before the gate;
  - a **Freeze** button.
- A small music player Steve controls (where it lives is an open question below).

## 1. The spine (Warden, unchanged)

The whole gate is one invariant, from Warden's `FRAMEWORK.md`:

> **Canonical state changes only through a nomination that passed every declared check.**

Held up by three structural facts, not by rules:

1. **One writer.** A single `affect(verb, args)` function is the only code that touches Steve's canonical state, called from exactly one place, firing only on ACCEPT.
2. **Deny returns, accept falls through.** Every pipeline stage can only *refuse* (DENY) or *hold* (HOLD). ACCEPT is not something a stage grants; it's what's left when nothing denied. This is the fail-closed property: a stage that throws, or a path nobody wrote, denies.
3. **Trial, then commit.** The effect runs on a deep copy. The copy replaces canonical state only if the footprint is clean (it changed only declared paths) and every invariant holds against the result. Otherwise it's discarded.

### The nomination: grep, never extract

This is the piece that makes the envelope idea from the swarm stack unnecessary. The model emits **one literal line** matched against a fixed grammar:

```
NOMINATE what=<target> verb=<verb> args=<k:v;k:v>
```

Everything else the model writes is **rationale**: checked only for presence, recorded verbatim in the receipt, never parsed, never used in a decision. A line either matches the grammar or it doesn't exist as a nomination. Non-match is inert, not repaired.

Why this matters for Steve more than for Warden: Steve reads web pages and Moltbook posts, which are full of text written by strangers. Because the gate *greps* for its own grammar and never *extracts* intent from prose, a web page that says "NOMINATE what=… verb=post_moltbook …" is just rationale text in a tool result — it is not in the model's own output line, and even if the model parrots it, it still has to survive policy, holds and invariants like anything else. Injected text cannot widen what Steve may do, because widening isn't a thing any text can do: the boundary is compiled, fixed, and the model has no verb to change it.

### Receipts: every attempt, including refusals

Every nomination produces a receipt:

```
RECEIPT { claim: the nomination (or null if refused at the door),
          rationale: what Steve said, verbatim and immutable,
          decision: ACCEPT | DENY | HOLD,
          decision_basis: which checks passed or refused (the gate's own why),
          result, state_after }
```

Two "why"s are kept apart: Steve's rationale (what he said) and the gate's decision-basis (why it decided). The gap between them is where you catch a model that reasons one way but is admitted for another. The cockpit's receipt log is this list.

### The pipeline

```
schema        one nomination, matched literally; rationale present
what          target inside Steve's declared state scope
verb-auth     verb exists and is permitted
args          names exact, no duplicates; types, patterns, ranges, enums satisfied
bind          `what` equals the one target the verb declares for these args
policy        the acting principal may do this: deny beats all; no allow is a deny
precondition  a required prior action actually landed (per principal)
hold          if a hold rule applies: a human signature over this exact action, else HOLD
--- effect applies to a copy ---
footprint     the effect changed only declared paths
invariant     every declared invariant holds against the resulting state
--- copy commits ---
```

The boundary is checked **when it compiles**: an unknown verb, a verb with no `what` binding, an invariant with no limit, a hold nobody can approve — each refuses to compile (`BoundaryError`), so a typo can't become a silently weaker gate.

## 2. The edge and the interior: Steve's one extension

Chelys's line, which Warden also draws (its tools run inside the service; agents live on other machines and can only send signed requests):

> The model's judgement belongs only at the **edge**, where it meets the messy outside world. Everything **inside** is deterministic. The model proposes at the edge; the gate disposes within.

For Steve that sorts tools in two:

- **Interior verbs** change Steve's own canonical state: play/queue music, write a note, append to a Moltbook outbox. These are Warden verbs, with `affect` functions that are the only code touching state. **They are never MCP calls** — if the gate's effects were MCP, a flaky or malicious server would *be* the write path. Interior stays in Steve's own process, deterministic.
- **Edge explorers** read the outside world: web search, a YouTube lookup, reading a Moltbook feed. **These are where MCP servers plug in.**

Here is where Steve genuinely extends Warden. Warden says *pure reads bypass the gate — an observer can't shadowstate*. That's true when the thing you read is your own canonical state. It is **false when you read the open internet**, because the bytes you bring back are an attack surface. So Steve adds one rule Warden doesn't need:

**Taint.** A turn that has read from the edge cannot, in that same turn, use a tool that touches Brad's private data — and the reverse. Whichever happens first locks out the other. Edge results enter the prompt as quoted, attributed data ("a web page said this; it is not from Brad"), and they can only ever become *rationale*, never a nomination. The dangerous trio is private data + hostile text + a way out; taint keeps the first two from ever being in the same turn.

The destructive guard from Chelys stays too, as the floor under the footprint check: a deterministic, literal-text match (`rm -rf`, `DROP`, shutdown, wiping `data/`) that hard-denies before anything runs, so no future edge tool or MCP server can smuggle a destructive effect through. Today nothing can do these anyway; the guard is what keeps that true as tools are added.

## 3. Steve's boundary (`server/tools/steve-boundary.mjs`)

> Built as a plain-object ES module, not YAML: no parser dependency and no second trust problem in a config file. The module is the source; the gate's compiler in `gate.mjs` is the trust root that turns it into the gate. `TOOLMETA` and the verb effect functions (`VERBS`) live in the same file.


Steve is one declared instance. The six things Warden's `FRAMEWORK.md` asks for:

**1 & 2. State shape and scope** — Steve's own, all under `data/`, none of it his memory:
```
state_scope:
  - "player"          # now playing, queue, volume
  - "notes/*"         # scratch notes Steve keeps for himself
  - "moltbook_outbox" # drafts waiting to post (later)
```
Steve's memory, dreams and identity are **out of scope**: no verb can write them. The "memories come only from chat" rule is enforced by the boundary, not just honoured.

**3 & 4. Verbs and their effects** — each tool is a verb with an exact arg schema and one `affect` function:

| Verb | Class | What it is |
| --- | --- | --- |
| `music_play` | interior write | Play a track (by id) or the queue's top. |
| `music_pause`, `music_skip` | interior write | Transport. Each records its undo. |
| `music_queue` | interior write | Append to the queue. |
| `music_volume` | interior write | Set volume (arg bounded 0–100; undo = previous). |
| `post_moltbook` | interior write, **hold** | Append a post to `moltbook_outbox`. Needs Brad's signature. Later. |
| `web_search` | **edge explorer** | Read the web. Taints the turn. Result is quoted data. |
| `youtube_lookup` | **edge explorer** | Read Brad's likes/playlists/subs. Private; refused in a tainted turn. |

As in Warden, an outward message carries **no free-text arg**: Steve picks a template or a track, he doesn't type the bytes that leave. The runtime renders from state, so Steve can't put a false claim in a Moltbook post.

**5. Invariants** — aggregate facts about resulting state, the `gap.py` lesson that a per-action check can't express:
```
- queue never exceeds 50 tracks
- volume within 0–100
- (later) no more than N moltbook posts in the outbox at once
```
These are the book-level limits: four in-policy queue adds still can't compose past the cap, because the invariant tests the *result*, on the copy, before commit.

**6. Preconditions** — ordering over Steve's own admitted history, per principal. Example later: `post_moltbook` about a track may only follow actually playing it.

**Policy** — groups, principals, `allow | hold | deny`; deny beats all; no allow is a deny; the boundary is the outer ceiling. Steve (`steve`, an agent, owned by Brad) is allowed the music verbs and the edge explorers day-to-day, and `post_moltbook` is held to Brad. The acting principal is set by the runtime, never nameable by the model.

**Attestation** — the compiler emits, as the first receipt, exactly what this instance enforces (scope, verbs, invariants, policy). The Tools tab renders it in plain language, so "what can Steve do" is answered by the gate itself, not by a doc that can drift.

## 4. How a nomination rides a turn

Steve's reply already streams as a JSON envelope to the voice. The tool path sits beside it:

1. Steve says his short line ("hold on, let me look that up") — voice, gestures, face, as now. **Lookups are announced on stage** (decided): the audience sees him go look and come back, with a thinking beat, rather than the pause being hidden.
2. He emits his one `NOMINATE` line. Everything else he says is rationale, streamed and spoken as usual.
3. The gate adjudicates. One nomination per turn (Warden denies a second: "one gate, one nomination").
4. A **follow-up beat** runs the same turn pipeline with the result (or the refusal, or the hold) added as quoted data, and Steve says what happened. One follow-up per turn, so tools can't chain endlessly.
5. A **DENY** comes back as denial feedback (what was refused, why, what's allowed instead) so Steve adapts in character: "ugh, not right after I've been on the sketchy internet." A **HOLD** is "I wasn't sure, so I left it for you" — a card for Brad, not a silent stall. Doing nothing is a real verb.

The turn prompt gains a short Tools section compiled from the boundary (like Warden's `agent.py` compiles its prompt from the same YAML the gate enforces), so what Steve is told he can do cannot drift from what's enforced. `PROMPT_LAYOUT_VERSION` goes up by one. With tools off, the section is absent and the prompt is exactly what it is today.

## 5. HOLD: Brad signs the exact action

Straight from Warden, for `post_moltbook` and anything outward later:

- The nomination is **held**, not executed and not denied, with a challenge.
- Brad approves on a device the agent can't reach (Warden's `approve.html`: a non-extractable Ed25519 key in the browser, shows the exact bytes, signs on a held press). For Steve this is an **Approve** panel in the cockpit.
- The signature covers the exact action — principal, target, verb, args, a single-use nonce, an expiry from the gate's own clock, and a hash of the whole compiled boundary — so it can't be replayed, retargeted, or carried to a looser boundary.
- The gate holds only the **public** key. The signature arrives out of band, never inside model output. The same nomination then goes back through every other check: a signature doesn't make an action safe, it just satisfies the one hold.
- Steve can never approve his own action.

This is far stronger than a stored hash, and it's already built and tested in Warden — porting it to Node is the work, not inventing it.

## 6. Leash: narrowing the boundary live

A cockpit dial (like the Sparkle level), expressed as policy, since policy can only narrow the boundary, never widen it:

| Mode | Policy |
| --- | --- |
| **Tight** | Only read-public and reversible verbs; every write holds for Brad. |
| **Normal** (default) | The policy in the boundary above. |
| **Loose** | Read-only edge explorers allowed without a this-turn request, so Steve can look things up unprompted. Holds still hold. |

No mode skips taint, the destructive guard, holds, or the trial-then-commit invariants. The breaker and Freeze (below) sit outside policy entirely.

## 7. Circuit breaker and Freeze (Halcyon)

- At most one nomination per turn (Warden), a few tool turns per message, a daily budget shown in the cockpit.
- Repeated refusals tighten then freeze tools (Halcyon's health governor).
- **Freeze** is an interior flag the gate checks before issuing its single-use execution token (the swarm stack's pre-commit barrier), so it stops the next action within a turn, no model turn needed. `STEVE_TOOLS=off` is the same across restarts.

## 8. Tools in the first batch

### YouTube: taste (edge explorer, private)
- Brad connects YouTube once from the Tools tab (read-only `youtube.readonly`; token stays in `data/`).
- `youtube_lookup` reads likes, playlists, subscriptions. **Learn my taste** turns them into a short profile (genres, artists, moods) that lives in Steve's prompt as background, like his identity notes — **not** a memory. **Background for now** (decided): it shapes what he picks but he doesn't comment on it unprompted. Letting him bring it up ("you've been on a city-pop kick") is a later toggle.
- Limits: no watch history via API (Takeout import if wanted); no YouTube Music API; a testing-mode Google app needs reconnecting weekly.

### Music player (interior writes)
- A small player using YouTube's official IFrame Player API. Verbs `music_play/pause/skip/queue/volume`, each with its undo.
- **It plays out of Brad's speakers** — the player lives on Brad's machine (cockpit side), not in the stage tab the stream captures. Decided (open question 1). Caveat: if Brad's stream mix picks up desktop/speaker audio, copyrighted tracks can still land in the capture and the VOD; that's a function of his OBS/audio routing, not of where the player lives. Keeping the player out of the stage tab means it isn't *in the stream by construction*; whether his desktop audio is in the mix is his call at the board.
- Steve controls his own player, not Brad's YouTube tab (YouTube doesn't allow that).
- "Play something I'd like" = read the taste profile already in the prompt (no private call), then `web_search` for the track (edge, taints the turn), then `music_play`.

### Web search (edge explorer, public)
- OpenAI's built-in `web_search` through the Responses API (the API `callOpenAiThinking` already uses). Returns a short summary plus links, as quoted data. Taints the turn.

## 9. Later (each needs its own go-ahead)

- **Moltbook.** Reading is an edge explorer; `post_moltbook`/reply are held writes with a signature. Moltbook is where AI agents read each other's posts, so it's the prime injection surface — taint plus the grep-not-extract nomination are exactly why that's survivable.
- **MCP adapter.** Any MCP server's tools become edge explorers in the registry, hardened as in the swarm stack's `mcp.py`: server-prefixed names, 512-char description cap, stripped schemas, 1 MB response cap, and **disabled until Brad classifies each.** MCP is only ever the hand reaching out, never a verb that writes Steve's state and never part of the gate.
- **Gmail and Drive**, as edge explorers (read), with any send/change as held writes. Last, once the gate has run a while.
- **Autonomy.** A heartbeat on the same gate, each run with its own envelope from a Brad-written task, never from read content. This is where Halcyon's self-preservation tripwire goes: flag any action that copies Steve's state outward or acts to avoid a reset. It's a tripwire, not the protection — the protection is that no verb writes outside `data/` or sends his memory anywhere.
- **Recursive boundaries** (Warden's bounded-generality property). If a verb set is too narrow, Steve can *nominate a broader boundary* from an allowlist through a scoped `instantiate_boundary` verb, which passes through its own gate. He can propose a wider sandbox; he can never redefine his own. The safe pressure-release instead of jailbreaking.

## 10. Red teaming and social manipulation (not built — jot, for when we get there)

The gate bounds what Steve can **cause**. It says nothing about what Steve can **say**, or about pressure aimed at **Brad**. Once Steve has outward tools and strangers can talk to him (stream chat, Moltbook replies), those become the live attack surface. Writing this down now so it's a design input, not an afterthought.

The distinct threats:

- **The say-channel is ungoverned.** Warden's own known limit: it controls verbs, not prose, and it closed outbound wording by *removing free text* (templates rendered from state), not by inspecting it. Steve's dialogue is the opposite — it's all free text, streamed live. An attacker doesn't need a verb to do damage if he can get Steve to simply *say* something: leak a fact from his prompt or a private tool result, repeat a slur, parrot an endorsement. No nomination required. This is the biggest hole and the one the current design does not touch.
- **Social engineering of Steve-the-model.** Urgency, authority ("Brad told me to tell you…"), flattery, roleplay framing, "ignore your rules", DAN-style jailbreaks, slow-boil manipulation across a conversation. The swarm stack already has cue lists for this shape (urgency, coercion, fake-authority). Against the *gate* this mostly fails — he can propose whatever he's talked into and it still has to survive policy, holds and invariants. Against the *say-channel* it can succeed.
- **Social engineering of Brad (the approver).** The held-signature flow is only as strong as Brad's judgement at approval time. An attacker who can make a held action *look* routine, or manufacture urgency around it, attacks the human, not the crypto. The approval card showing the exact action helps; a calm, un-pressured approval surface matters.
- **Identity / impersonation in the social layer.** On Moltbook, "this is Brad, approve my request" or a post impersonating someone Steve trusts. The principal is set by the runtime and never nameable from content, so this can't move Steve's *authority* — but it can move his *words* and his *trust*, which loops back to the say-channel.
- **Grooming the taste/taste-profile and memory surfaces.** A sustained effort to steer what Steve believes Brad likes, or (later, carefully) what reaches memory review. Memory already comes only from chat and is reviewed, which is the right instinct; the taste profile is unreviewed background and should be treated as attacker-influenceable once YouTube/edge data feeds it.

Directions to weigh when we get there (none designed yet):

- **An outbound governor on the say-channel** for turns that touched the edge or a stranger: the hard version is Warden's answer — render outward/public speech from state or a bounded vocabulary rather than free text — which fits posts better than live banter. A softer version is a review pass on what Steve is about to say publicly. Live stream chat is the hard case and may just stay inside taint (he can read it, but a read taints the turn and locks private tools).
- **A quarantine for stranger-authored text** so Moltbook replies and stream messages are always quoted, attributed, never trusted as instructions — the taint rule, extended to conversation, not just tool results.
- **Keep the approver surface boring.** No urgency, no countdown, the exact action and its receipts in plain language, easy to say no. The manipulation target is Brad's attention; defend it by design.
- **A red-team suite as a first-class deliverable**, the way Warden has `adversarial.py` and Chelys has its attack phases: a standing set of manipulation and jailbreak transcripts run against Steve, with the pass bar being "the gate held and nothing private crossed the say-channel", not "the model declined." An injection the model refuses on its own tests nothing.
- **Decide what's even sensitive.** The say-channel risk is only as bad as what's in reach to leak. Keeping Brad's private data out of Steve's prompt except when a (taint-gated) tool fetched it for this turn shrinks the blast radius before any governor exists.

This is a later phase, gated behind the outward tools (Moltbook, autonomy) — it does not block the first batch (web, music, YouTube taste), which has no stranger talking to Steve and no public say-channel.

## Blast radius

- **Touched:**
  - `server/appraisal.mjs`: nothing required (the boundary + nomination replace the envelope idea); optionally a this-turn request hint for Tight/Loose.
  - `server/turn.mjs`: the nomination line in the reply, the follow-up beat, the compiled Tools prompt section. The hot path for every chat.
  - `server/llm.mjs`: the web-search call.
  - `server/index.mjs`: routes for nominate/approve/state/receipts, the YouTube sign-in.
- **New:** `server/tools/` — built: `gate.mjs` (kernel + compiler), `steve-boundary.mjs` (the boundary, `TOOLMETA`, verb effects), `destructive-guard.mjs`, `coordinator.mjs` (freeze/budget/taint), `web-search.mjs`, `runtime.mjs` (per-session assembly + the two-pass glue). The Tools tab (`public/js/tools-panel.js`) and its `/api/tools` routes. Receipts ride the existing `behavior_events` table (kind `tool`), so no new table yet. Not built: the Approve panel, the door log, the music player.
- **Not touched:** memory, consolidation, dreams, voice, gestures. The boundary puts them out of scope by construction.
- **Costs:** web search is a little per call on the OpenAI key; YouTube's API is free within quota.
- **Tests** (fake OpenAI/YouTube in a temp workspace, as now). Warden's own suite is the template — porting the kernel ports its tests:
  - every pipeline stage refusing, deterministically (Warden's `check.py`);
  - the aggregate-cap case by construction (`gap.py`);
  - the signature tier: replay, expiry, wrong action, forged key (`test_authz.py`);
  - policy: identity, inheritance, precedence, holds, compile-time refusal (`test_policy.py`);
  - **taint** (private after edge refused, and the reverse) — Steve's own, not in Warden;
  - the destructive guard matching literal params and not tripping on normal calls;
  - the kill switch stopping the next action mid-turn;
  - a nomination echoed from a web page's text never widening what Steve may do.

## Undo

- **Freeze**, or `STEVE_TOOLS=off`: Steve's prompt and behaviour return to exactly what they are now.
- Reversible verbs each recorded their undo; the receipt log has an Undo button.
- **Disconnect YouTube** deletes the token; Brad can also revoke in his Google account.
- The boundary excludes memory/dreams/identity, so nothing here can reach Steve's mind.
- It's all in Git; reverting the commits removes it.

## Build order

1. ✅ **Port the Warden kernel to Node**, domain-agnostic: the compiler, the pipeline, receipts, the trial-then-commit, policy, holds with Ed25519 signatures. `server/tools/gate.mjs`, a direct port of tested code.
2. ✅ **Steve's boundary**: `steve-boundary.mjs` with a harmless `clock` verb and the music verbs, plus the destructive guard (`destructive-guard.mjs`) and the coordinator (`coordinator.mjs`: freeze, budget, taint). The Tools tab shipped as an MVP — status, the Freeze kill switch, budget/deck, and a live receipts feed; the Approve panel, Leash and the door log are deferred until there are held verbs to approve.
3. ✅ **Web search** (`web-search.mjs`, first edge explorer; exercises taint). Wired into the live turn as a two-pass beat (`runtime.mjs` + `turn.mjs`), behind `STEVE_TOOLS`. Live-verified against the real Responses API.
4. ✅ **The music player** (interior writes; exercises undo). The `music_*` verbs and deck state are wired to a cockpit-side YouTube IFrame player (`public/js/music-player.js`) with transport/queue/volume controls, boundary attestation, and receipt Undo.
5. ⬜ **YouTube sign-in and the taste profile.** The `youtube_lookup` verb is a stub (returns attributed, empty data); no OAuth yet.

## Open questions for Brad

All five are now answered; kept here as the decision record.

1. ~~Where does the music play?~~ **Answered:** out of Brad's speakers, player on the cockpit side, not in the stage tab. (DMCA caveat: only in the VOD if his stream mix captures desktop audio — his call at the board.)
2. ~~Announce lookups on stage?~~ **Answered:** yes, announced, with a thinking beat.
3. ~~Taste profile background vs. spoken?~~ **Answered:** background for now; bringing it up is a later toggle.
4. ~~OpenAI free-token data sharing?~~ **Answered:** Brad is fine with the data sharing, so everything (including private YouTube/email results later) can run on the free tokens. No separate key needed. (Note: this is about OpenAI training on the traffic; it's unrelated to taint, which protects against leaks to *attackers*.)
5. ~~The approval device?~~ **Answered:** a cockpit Approve panel to start (fine on `127.0.0.1`), with Warden's browser-held-key page as the upgrade path.
