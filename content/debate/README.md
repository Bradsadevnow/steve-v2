# Debate premise deck

`premises.json` contains the 60 original Defend This Position premises copied unchanged from `C:/Users/bradl/podcasting/SSP/randomizer/positions.js` and six new cards for the show. New cards are appended so existing card IDs stay stable. It is a plain JSON array of strings, kept outside the ignored runtime `data/` directory so it can be versioned with the project.

Open **Premise Deck** in Steve's cockpit and press **Draw Premise**. The first draw starts the run. **Test order** starts with the middle seat, the gym nemesis, and the villain budget. It repeats the same full sequence on a fresh run. Choose **Shuffle** before the first draw for random draws without repeats until the deck is exhausted. Steve defends the draw and builds on whatever Brad adds to the bit. **Add Challenge** adds a twist to the same draw. Brad controls the pace. The original optional Chaos cards remain in the randomizer's retained `defense.js`.

Use **Manage cards** to read, edit, add, skip, or move cards. The list sets the sequence for **Test order**. The original file stays intact. The server saves changes separately and snapshots the configured deck when a new round starts, so a save won't change the cards in play.

**Steve opens** is on by default. A draw sends Steve the current card and streams his opening argument. Turn it off to draw silently and take the first turn yourself. The cockpit remembers the choice in that browser. This does not change Thinking.

## SSP frontend cleanup

The randomizer now exposes only Question Deck. Its defense panel, mode picker, and imports of `positions.js`, `defense.js`, and `defense.css` were removed from `index.html`. The lineup editor's shared styles were preserved in `style.css`, including the narrow-screen layout. The roster sits in a full-width panel with no empty mode-switch space.

The original defense files, tests, and browser storage were retained for later cleanup. Question history, custom questions, topic selection, and speaker rotation remain unchanged. The existing HTML script-loading assertion was updated to expect only the question bank and app script. The source README labels the defense implementation as retired from the frontend.

Verification: all 17 existing question/defense checks passed on the prepared files; all 33 literal question-app element references still resolve; one main panel remains; no defense scripts or stylesheet load. Installed files were checked against the tested copies. Visual browser inspection was unavailable in this session. No deployment was performed.

Original frontend files were backed up under `C:/Users/bradl/AppData/Local/Temp/ssp-question-only-ytWalc/originals` before applying the cleanup.
