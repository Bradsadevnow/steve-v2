# Cockpit art needs

Started 2026-12-08 for Brad's art consistency pass (ChatGPT images). Everything below is cockpit UI art. Steve's world art (imagination anchors, Dream Theater pictures, 3D sets) is separate and already has its own pipeline.

**Style for the whole set:** 2D anime cel chibi stickers, thick soft outline, glitter and glow, transparent background, readable at about 30 px tall. Original art only: no existing game, app or brand styles (the Cards tab is our own card game, not a copy of any boxed one). Text on a sticker is part of the picture, so the words must match the tab or button exactly.

**Palette:** the cockpit's pinks and purples (`--accent #ffa5dc`, `--pink #ff74c8`, glitter gradient `#ffaddd → #f58ad5 → #c9a6ff`) on a dark plum background (`--bg #14101b`). Emotion and reaction colours below are already in the code, so icons should use them.

## 1. Tab stickers (wrong today)

The nav tabs are baked PNG stickers from different batches, and four show old names. One matching set of eight is needed:

| Tab | Today | Needs |
| --- | --- | --- |
| Chat | `cockpit-labels.png` sprite | Redo in the new set |
| Starters | `starters.png` | Redo in the new set |
| Cards | reuses `starters.png` (says "Starters") | **New** |
| Stage | `reactions.png` (says "Reactions") | **New** |
| Memory | cut from `memory-identity.png` (half a sticker, faded edge) | **New** |
| Dreams & Imagination | `dreams.png` (says "Dreams") | **New** |
| NerdStats | `behavior.png` (says "Behavior") | **New** |
| Settings | `cockpit-labels.png` sprite | Redo in the new set |

The CSS for these is at the top of `public/css/cockpit.css` (`.sticker-*`). The hidden text inside each sticker stays for screen readers.

## 2. Button stickers in use

- **Thinking** toggle and **Send** in Chat (sprites in `cockpit-labels.png`).
- **Manage cards** (`manage-cards.png`).
- Unused sprites still in `cockpit-labels.png`: deck, draw, challenge, end. Drop them from the new sheet unless a button wants them.

## 3. Page title stickers (optional)

Each tab's `<h1>` is plain text today: Starters, Memory, Identity, Cards, Stage, Dreams & Imagination, Imagination, Dreams, NerdStats™, Settings. Title stickers matching the tab set would tie it together.

## 4. Icon sets (used in several places)

Stand-ins today are styled text and emoji. Small square icons, about 24–32 px:

- **Eight reaction families:** happy, amused, surprised, curious, confused, annoyed, nervous, sad. Colours from `REACTION_COLORS` in `public/js/memory-graph.js` (happy `#ffd86b`, amused `#ffb27a`, surprised `#ff7ccf`, curious `#7fd4ff`, confused `#a3f0e0`, annoyed `#ff8a73`, nervous `#d9b3ff`, sad `#8fa0ff`). Used by the NerdStats heatmap, turn chips, the Chat turn drawer and the memory map legend.
- **Six emotions:** joy, sadness, anger, anxiety, excitement ("Hype"), curiosity. Colours from `EMOTION_COLORS` in `public/js/mood-prism.js`. Used by the mood radar, the Emotional Universe and the NerdStats mood ribbon.
- **NerdStats sections** (from the 2026-12-08 overhaul): Reads, Remembers, Feels, Speaks, Performs, Tools, Dreams.

## 5. Small extras

- Empty-state art: Chat's "Say hey to Steve" cat glyph, empty lists elsewhere. A tiny waiting chibi Steve would fit.
- Favicon: `steve-sticker.png` is the full logo scaled down; a square 32 px cut would read better in the browser tab.
