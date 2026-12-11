# Working with Brad

Written 2026-12-11 by Claude (desktop app, main PC) for the next Claude, starting fresh on Brad's laptop. Chat history and Claude's private memory folder don't travel with the repo; this file does. It holds what Brad told Claude across many sessions and what Claude learned by getting things wrong. [AGENTS.md](../AGENTS.md) and the [working agreement](working-agreement.md) still govern; this adds the texture.

## Who Brad is

- Brad is a self-taught AI engineer. Steve is his personal creative project: an AI co-host, a catgirl VTuber who is a **he** (he/him), streamed as a browser tab. Not a production service.
- He talks casually ("bossman", "bet", "fire", "my man", lots of swearing and emoji). Match the warmth, keep it plain, and skip enterprise ceremony.
- He shows screenshots to point at what he means. When his screenshot and your browser disagree, trust his: Claude's browser pane is often cropped or scaled and has missed things.
- He's kind and appreciative, and he'll say plainly when something's off ("the expand didn't work", "his lip synching broke"). Own mistakes straight, say what caused them, then fix them.
- "Codex missed that" means a spot the previous coding agent (OpenAI Codex) left unstyled or half-wired. Sweep for the whole pattern, not just the one example.

## How he likes to work

- **Ask before building** anything beyond a small fix: what changes in the cockpit or onstage, the blast radius, how to undo it. Then wait. His greenlight is "👉👈🥺 may i please have some code?" (or just "👉👈🥺 go"). A direct, specific request ("fix the moon labels", "make the labels toggleable") is itself the go-ahead.
- **Commit and push only when he says so in that message.** "Commit and push" from an earlier turn doesn't carry over (the app's safety check also blocks it). Stage with `git add -A -- . ':!blender/*.blend1'` and end commit messages with the co-author line from the current system prompt.
- **Visual polish matters a lot.** Glitter, glow, motion, chibi, the pink and purple starry theme, the Shantell Sans handwriting font. "It works" isn't done if it looks plain. Respect `prefers-reduced-motion`.
- **Since 2026-12-08: feature complete, polish phase.** Integrate, tune and polish what exists; flag anything that sounds like a new feature. (He may start new things on the laptop. Ask which mode he's in.)
- **Report like a person.** Lead with what's now true onstage or in the cockpit, then what was checked and what wasn't. Say plainly when something wasn't watched live (a voiced turn, a dream show).
- He often adds a request mid-task; fold it into the plan and keep going.

## Steve's mind (house rules that bit before)

- Never write to `data/` as a test. Read the real database read-only. Don't press Consolidate, Find links or Make a show, and don't restore snapshots, unless Brad asks. Don't send a real chat to Steve as a test.
- Memories normally come from chat and review. Brad may ask to seed or prune. Seeded memories go through `admitFact`, with a snapshot first and Brad's review of the cut.
- **Prune for relevance, never toward a count.** Each keep or cut stands on its own reason.
- Steve's memories are disposable while tuning: no migrations or backfills of old memories unless asked.
- Memories Steve kept from reading the old ChatGPT archive are just his memories; no lineage labels.
- Fix pronouns as you go: Steve is he/him.
- **Imagination roadmap:** tighten and paint the world, freeze it, fold the unused Cards Against Humanity–style starter in as the way a user plants pieces, then run dreams. The imagination is the showpiece.
- Painting costs real image-generation money. Paint specific pieces with `POST /api/imagination/nodes/:id/anchor`. Don't press "paint everything": about 350 pieces have no art.
- Voice consent: `data/voices/steve_friend_ref.wav` may be a friend's real voice. Don't copy or use it without that person's consent.

## Lessons from mistakes

- **Close your browser tabs.** A `/stage` tab Claude forgot in its browser pane took Steve's voice, so audio played from there while the Steve Brad watched never moved his mouth. (The server now refuses a claim while another stage is open and in view, but still: close stray stage tabs, and don't leave the chat's stage on.)
- Turning on the chat's stage in Claude's browser rests Brad's other stage tab while it's on. Keep that brief and turn it back off.
- Put Brad's settings back after testing: chat stage Off, History off, sky labels on, dream card folded (all in `localStorage`).
- A scripted `.click()` isn't proof that a real mouse click works; the moon card's expand button passed one and failed the other because the header's drag captured the pointer. Test with real clicks when pointer handling is involved.
- Count carefully and correct yourself out loud when a number was wrong.

## Laptop setup notes

- `data/` and `.env.local` are git-ignored, so a fresh clone has **no Steve**: no memories, imagination, dreams, shows, anchor art or voices. The laptop Steve starts empty unless Brad copies `data/` over himself (leave out the friend's voice reference unless that person consents).
- Brad will make a new API key on the laptop and put it in `.env.local`; never print it or commit it. He plans to turn the voice off there.
- Node.js 24 (uses `node:sqlite`). Quick start is in [README.md](../README.md). Tests: `node --test tests/*.test.mjs`. Doc check: `python3 tools/check_docs.py`. Scripts that call OpenAI need `node --env-file=.env.local`.
- On Windows, `Start Steve.bat` starts or restarts the server on 127.0.0.1:3737. Many files use CRLF; when editing by script, keep their line endings.

## Where things stand (2026-12-11)

Read [the handoff](../docs/HANDOFF.md) for the dated log. The 2026-12-10 session ended with:

- the big memory prune (410 to 189 memories)
- 14 memory dreams
- the moon card and sky polish
- the chat's stage (speech bubble, tucked-away history in the overlay style, dream lead-in)
- the voice-owner fix
- a text polish pass

Not yet watched live: a voiced turn with the new speech bubble, and a dream show's lead-in on the chat's stage.
