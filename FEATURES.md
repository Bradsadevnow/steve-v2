# Steve v2 features

Steve is a local AI co-host you can chat with, give a ridiculous position to defend, hear talk, and watch react on a 3D stage. He remembers, consolidates what he learns, dreams, and performs his dreams as little picture shows. The cockpit is where you operate the show. The stage is the separate browser view you can capture for the audience.

## Cockpit at a glance

| Tab | What you can do |
| --- | --- |
| **Chat** | Talk to Steve, draw a starter, watch his holographic **Mood Prism** (click it for his **Emotional Universe**), see a card for each search or rickroll under his reply, and leave rehearsal notes. |
| **Starters** | Choose a format (**Ask a question** or **Defend a position**), pick topics or draw order, edit cards, and look up recent questions. |
| **Stage** | Cast bar (`Steve`, `+ Girl`, `+ Carol`), **Blender sets & props** launcher (23 sets, 21 props, `Anchor_*` snapping), pop open **Mood demo on stage**, adjust camera/backdrop/overlay/motion, filter **Move library** by body-part pills, fine-tune in **Tune**, double-click or drag onto **Sequence** timeline, and control **Whimsy bed music** (including Mute). |
| **Memory** | Browse the memory sky (each star glows in the feeling Steve had in the chat it came from; a seeded memory with no chat glows in its mood stamp's strongest emotions), review suggestions and links, approve **Identity** notes, run consolidation, and manage snapshots. |
| **Dreams & Imagination** | Play the **✨ Daydream deck** under the constellation, explore Steve’s **Imagination** constellation/tree (expands live on new consolidation dreams) with a toggleable **Dream library** (highlighting linked Places/Characters/Artifacts grouped by type) & **Inspector**, plus **Dream Theater** shows directly below (using up to 16 labeled UW anchor PNGs via `gpt-image-2` `/v1/images/edits`). |
| **NerdStats** | Tool receipts and attestation, then **Turn by turn**: how Steve reads, remembers, feels, speaks and performs across recent turns, and each turn's whole story. |
| **Settings** | Set Sparkle level, model, voice, diagnostics, and live 6-emotion readouts. |

## Chat and model behavior

- **One continuous conversation.** Activities supply a premise, objective, or rules for the current exchange. Steve keeps the same identity, short-term history, long-term memory, and running mood across activity changes.
- **Live text streaming.** The cockpit shows Steve’s dialogue as it arrives. The model proposes structured dialogue, a base pose, an affect shift, optional expression cues, and memory nominations. The server validates those fields before applying the result and can fall back on malformed proposals.
- **Retry a provider failure.** Chat shows the error beside **Retry reply**. Turn Details records the failed attempt. Retrying reuses the original message or starter while its activity is current. The successful attempt is the one that joins the conversation.
- **Thinking on demand.** Chat remembers the selected level across activities and reloads. The six Steve labels map to Off, Low, Medium, High, Extra High, and Max. Thinking-enabled OpenAI chat requests a reasoning summary alongside the reply. Live summaries appear separately in the cockpit and are saved in Turn Details. The conversation history and stage use Steve’s dialogue.
- **Chat provider.** A configured OpenAI key selects `gpt-5.6-terra` for chat. The cockpit shows the configured provider and the model used on the latest reply. The server retains its OpenAI-compatible local fallback for existing configurations.
- **Browser microphone input.** **Mic** uses the browser’s speech recognition where supported. Start it to dictate into the chat field, then press it again to send. Steve’s own voice is described below.
- **Exchange controls.** **Save for training** stores a local review copy with activity and generation references, then clears the active exchange. **Bin exchange** clears it without creating that training copy. Both actions leave structured turn observations and private feedback available. Internal receipts can still hold details from a binned exchange.
- **Conversation budget.** The default is 10,000 estimated conversation tokens, adjustable in Settings. A short conversation uses the history it has. When the budget fills, older messages fall out of the prompt window and stay in local storage.
- **Mood Prism and Emotional Universe.** The Chat sidebar draws Steve's six emotions as a holographic sticker star that morphs when a turn moves his mood, with a glitter pop on the emotion that moved most; the six values sit underneath. Clicking it opens his **Emotional Universe**: his mood over time as a glowing streamgraph river, sparkle stars and hearts on peaks, moon markers where he slept, emotion chips to hide feelings, and a scrubber showing what Brad and Steve said at each point. **🍝 Rainbow Spaghetti** (one neon line per emotion) is behind a toggle. It reads `GET /api/affect/history` (local-only) and never changes his mood; Sparkle **Off** and reduced motion stop the animation. See [the prism](public/js/mood-prism.js) and [the universe](public/js/mood-universe.js).

See the [turn pipeline](server/turn.mjs), [model providers](server/llm.mjs), and [cockpit controls](public/js/controls.js).

## Conversation activities

### Open Conversation

Type a message or dictate one and start talking. After a starter, your next message is ordinary chat, with Steve’s opener still in the conversation.

### Ask a question

- The shipped banks contain **300 questions across 12 topics**, including technology, gaming, governance, space, and conspiracy theories.
- Choose the topics in **Starters**. The deck draws from enabled cards without repeats until it runs out.
- **Draw a starter** in the Chat sidebar's Activity box (always there, even in open chat) gives Steve the first move; once a starter runs it becomes **Draw next**. He gets the card as context and opens with a quick beat and a question in his own words. Chat shows his opener, and **Recent questions** in Starters keeps the original card text.
- **Manage cards** supports adding, editing, disabling, and deleting questions. Updates apply after a deck reset.

### Defend a Position

- The shipped deck contains **66 premises**. Set **Test order** for repeatable rehearsals or **Shuffle** for a surprise.
- Steve pitches the selected position with conviction. Push back, add a detail, or move on in Chat. **Set twist** adds a detail to the next repeat of that opener.
- **Starter controls** keeps the last draw, **Repeat opener**, and **Reset deck**. **Draw next** advances the deck.
- The deck editor supports adding, changing, disabling, and deleting premises. The deck uses the version it started with until reset.

### Daydream deck (the card game)

The card game moved out of Starters and its own Cards tab into the Imagination tab, under the constellation (2026-12-09).

- **Draw black card** (or click the deck) deals a single-blank black prompt and a hand of 6 white cards from **All cards**, **Unicorn Warehouse**, or **Standard** ([card deck](server/card-round-deck.mjs)). **Redraw hand** keeps the prompt. Black cards don't repeat until the pack runs out.
- Pick a white card, or write your own, and the filled-in card glows under **Your daydream**. **✨ Daydream it** sends it to Steve.
- Steve writes a short first-person daydream from the filled card. The dream scene sampler offers him three places, two characters and two props that fit the card, matched by whole words (each card word scores 3 if it is in a piece's name, plus 2 in its summary, plus 1 in its art sheet, up to 6), and he sets the story in whichever place fits best. Steve sets it in the offered place by name and lists the world pieces he used. It is saved as a dream tagged *daydream* and linked to every world piece it names (its place, cast and props, offered or not; one-word names only when capitalized), so they show as its cast and rise in the dream list.
- The show pipeline then makes it a Dream Theater show: missing anchors for its cast first, then four scenes with pictures, then his voice. The Steve card follows each step with a sparkle bar, and **▶ Play on stage** appears when the show is ready. One daydream at a time, and not while another show is being made.
- **✨ Daydreams** beside the constellation (next to Dream library and Inspector) lists only daydreams, each with its card, its show's status, and **▶ Play on stage** when the show is ready. Clicking one lights its cast on the constellation and opens it in Dream Theater. The Dream library there lists only dreams. The list refreshes when a daydream finishes.
- Daydreams use the world but don't add pieces to it yet. [Daydream server](server/daydream.mjs) · [Deck](public/js/daydream-deck.js)

The same activity identifiers follow a turn into receipts, archived exchanges, and memory sources. The activity registry gives new activities a place to define their own start behavior and actions. [Activity registry](server/activity-registry.mjs) · [Question deck](server/starter-deck.mjs) · [Premise deck](server/premise-deck.mjs) · [Card round deck](server/card-round-deck.mjs) · [Activity records](notes/activities.md)

## Reaction, mood, and expression

| Term | What it means in Steve |
| --- | --- |
| **Appraisal** | How Steve reads the current moment. The OpenAI appraisal asks for a primary reaction, a distinct secondary reaction, and two search phrases before composition. |
| **Appraisal intensity** | How strong the primary reaction feels on a 1–5 scale. |
| **Affect** | Six independent persistent parameters (`0..1`): **Joy**, **Sadness**, **Anger**, **Anxiety**, **Excitement**, and **Curiosity**. They carry forward, drift toward baseline, and take bounded shifts when a turn commits. |
| **Expression cue** | A physical gesture or facial beat that can play over the base pose. Its intensity is set separately from appraisal intensity. |

- **Six live reaction families, one per emotion.** Joy, Excitement, Curiosity, Anger, Anxiety, and Sadness, each named and coloured like the emotion it mainly moves. The old families live on as sub-reactions inside them (Joy holds pleased, relieved, caught off guard and holding back a laugh). Turns and memories saved under the old ten names read as their new family. The primary reaction contributes to affect and informs the reply. The appraisal's search phrases find the topic, and its short read of the situation helps rank what they find; reaction labels no longer pick memories.
- **72 authored expressions.** Nine cues per old family across Quiet, Conversational, Big, and Signature bands, now filed by emotion (one cue file per family): Joy and Curiosity hold 18 each, the others 9, until Brad re-records and re-balances them. Supplemental cues are also available for rehearsal. An appraisal can be intense and still produce a restrained cue.
- **Body-part index.** Browse Reactions by body part, filter by reaction family, and try moves on stage. Drag moves from the library to the sequence timeline (up to 60 moves, starts up to 20 s). Each actor's moves share one row, coloured by body part, with overlapping moves stacked; click a bar to set its exact start, switch its actor or remove it, or drag it to retime it. The timeline previews when moves share a body part and have to take turns. The reply model sees its existing cue catalog grouped by body part.
- **Cue rehearsal.** Pick a cue and set its intensity, or schedule a sequence of cues together and in sequence.
- **Gestures land on sentences.** The model names the sentence a gesture belongs to (`"sentence": N`), never a start time. The stage releases each sentence’s gestures when that sentence becomes audible in his voice, or times them by estimate when the voice is off. A gesture whose sentence has already passed is skipped. A reply carries up to nine cues.
- **Layered beats through the whole reply.** The prompt asks for 2–4 moves on every sentence, on different body parts, so they build one beat together; a reply can carry up to 60 moves over 40 sentences (Dream Theater scenes too).
- **Moves for how he feels.** Each turn's menu adds the whole-expression moves of his primary and secondary reaction family (for Joy and Curiosity, 28 more moves) to the body-part and authored moves. Dream scripts see every family's moves.
- **Holds on most moves.** 36 of the 70 moves can hold at their peak for up to 6 s (`holdMs`), so a lean, smirk or look can last a sentence; moves that bounce or shake play through, and a hold they can't do is dropped instead of losing the move. `"timing": "then"` follows the previous move and `"together"` shares its start.
- **Expressive for the whole reply.** His face holds the reply’s feeling while he talks (an afterglow at half strength after an impulse pose). While he speaks, only the upper face (brows and eyes) carries the emotion, so the mouth stays free for lipsync.
- **Layering and interruptions.** Compatible body regions can animate together. When cues overlap on a region, the scheduler spaces them out. You can stop a performance or take over with a manual pose. The stage reports played, interrupted, and skipped outcomes back to the cockpit.

See [appraisal](server/appraisal.mjs), the [reaction registry and scheduler](server/reactions.mjs), and [stage receipts](server/stage-performance.mjs).

## 3D stage and operator controls

- **Separate avatar view.** `/stage` renders the VRM with Three.js inside a 3D room (`public/models/hostage_studio.glb`, made in `blender/hostage_studio.blend`). `/controls` is a separate cockpit, so rehearsal notes and diagnostics stay off the stage view. The stage is built to be streamed as its own browser tab.
- **Base poses.** Nine presets include Neutral, Happy, Thinking, Confused, Scared, Excited, Speaking, Laughing, and Annoyed. Timed impulse poses can return to the previous or sticky pose.
- **VRMA and procedural motion.** Matching VRMA clips crossfade on the stage. Poses without an authored clip use procedural posture and motion. Speaking, Laughing, and Excited clips ship with the project.
- **Stage composition.** Choose face, bust, waist, or full-body framing. Switch backgrounds, including keyed colors or transparent, and toggle captions, the chat overlay, blinking, idle motion, or VFX.
- **Chat box on stage.** **Stage → Overlay → Chat box on stage** adds a small glowing text box along the bottom of every `/stage` window, so you can talk to Steve from the stage screen while the cockpit stays on whatever you are tuning. A message there is an ordinary chat turn (it shows in Chat too); replies come back through the bubble and caption, and the overlays lift out of the box's way. The box is part of what streams, so turn it off before going live.
- **Music title.** **Stage → Overlay → Music title** shows or hides the bottom-left song name. The **Enable Whimsy audio** prompt still shows when the music is waiting for a click.
- **Mood shapes idle motion, face, pupils, and Whimsy.** **Joy** opens posture and brightens Whimsy chimes; **Sadness** lowers gaze and thins Whimsy arrangement; **Anger** braces shoulders, furrows brows (`Fcl_BRW_Angry`, `Fcl_EYE_Angry`, narrowed `Fcl_EYE_Close`), and adds harmonic edge; **Anxiety** adds micro-fidgets and harmonic mutation; **Excitement** leans forward and lifts Whimsy tempo; **Curiosity** tilts the head and dilates iris/pupils (`Fcl_EYE_Spread`).
- **Mood Demo.** Click **Mood demo on stage** in the **Stage** tab (or press **M** on `/stage`) to open the 6 color-coded preview sliders on `/stage`. **Neutral preview** resets the preview sliders to baseline; **Return to live** or **Esc** restores the latest live state without touching saved affect or memory.
- **Whimsy bed music.** Auto-starts on `/stage` (unlocked on first click or via the bottom-left `#whimsy-badge`), ducks automatically when Steve speaks, auto-scores Dream Theater, and can be muted/unmuted or stopped from **Stage**.
- **Steve names the conversation.** He gives the chat a 2–6 word name (and renames it when the talk clearly moves on). The name shows as a glittery chip by the **Chat** heading, on NerdStats turn cards and the turn popup, and as the saved conversation's name in **Memory**. Each new name becomes the Whimsy bed music's seed phrase, and the feeling he named it in picks a random style from that feeling's group (Joy: bossa nova, swing, ragtime, waltz; Sadness: drone, hymnody, doo-wop, neo-soul; and so on), with a gentle crossfade; untick **Score from conversation name** on **Stage** to keep the music as it is.
- **Several stages.** Any number of stage tabs can be open. The one playing Steve’s voice follows the real audio; the others time gestures by estimate. A hidden tab keeps sampling its timeline.
- **Stream Deck hooks.** The Windows launcher opens the cockpit and stage. Local actions can select a camera, trigger a cue, toggle microphone input, or record an appraisal rating. The repo includes Stage and Push to Talk artwork. Physical button assignments belong to the operator’s Stream Deck profile.

See the [VRM runtime](public/js/vrm-runtime.js), [VRMA drop-in guide](public/animations/README.md), and [stage Mood Demo](public/js/stage-mood-demo.js).

## Steve’s voice

- **Local streamed voice.** By default (`STEVE_VOICE_ENGINE=vox`) the server starts a local VoxCPM2 engine (audio.cpp, under `~/.unsloth/audio.cpp`) with Steve’s reference voice in `data/voices/steve_catgirl_ref.wav`. The reply is split into phrases as GPT writes it, and each phrase streams to the stage as 48 kHz PCM, so he starts talking before the reply is finished.
- **Tone from appraisal.** The primary reaction and its intensity pick delivery words (“amused, trying not to laugh”). The model can use one speech tag per sentence: `[laughing]`, `[sigh]`, `[whisper]`, `[gasp]`, `[breath]`.
- **Lipsync and sentences.** The stage analyses the audio for lipsync and reports each sentence as it becomes audible, which is what times his gestures. Playback reports keep what was generated apart from what was actually played.
- **Fallbacks.** `STEVE_VOICE_ENGINE=clip` speaks one whole clip after the reply; `off` disables voice. If the engine fails before any audio, the turn falls back to a clip once; after he has started talking, the rest is dropped rather than repeated in another voice.

See the [voice engine](server/voice-engine.mjs), [voice stream](server/voice-stream.mjs), and [stage voice](public/js/stage-voice.js).

## Sparkle

- **Cockpit.** Drifting glitter dust, shimmer on buttons, a dense cursor trail of stars, bursts when things happen (a memory approved, a dream ready), feeling chips with their own colours and glyphs, and cat-themed empty states.
- **Stage.** Glitter drifts around Steve in his mood’s colour, a swirl rises when he starts talking, sparkles follow his mouth while he talks, and each gesture twinkles on the body parts it moves.
- **Levels.** Settings → Sparkle: Off, Cozy, or Max, stored per browser. Reduced-motion users start at Off. The stage follows the cockpit’s level live.

See [cockpit sparkle](public/js/sparkle.js) and [stage effects](public/js/vfx-layer.js).

## Memory and identity

- **Pinned and learned identity notes.** Pinned notes carry through conversations. Learned notes have a separate history and can develop through Sleep. Both are visible under **Memory & Identity**.
- **Facts need review.** Steve can nominate material from an exchange. The operator can approve or reject proposals, add a fact directly, correct an existing fact, or retire one. Exact normalized duplicates can merge source references. Corrections can supersede a previous version.
- **Episodes come from real turns.** Use **Keep an episode** in a committed turn’s details to write a short summary worth recalling. It keeps the underlying turn and activity references. If its only source is binned, it becomes ineligible for recall.
- **Search the library.** Filter by keyword, day, reaction, activity, or record type. Open a saved fact or episode to see its sources and recent recall.
- **Local meaning search.** SQLite holds the library. The optional local MiniLM embedding model and sqlite-vec add semantic similarity. Keyword recall works when the index is missing or unavailable. The turn trace shows which retrieval path was used.
- **Emotional memory context & mood-congruent recall.** New facts record an `affect_json` snapshot: Steve's strongest feeling across their `sourceTurnIds`, so memories approved after Sleep keep the conversation's mood rather than the post-Sleep reset. Recall is one search: each memory is scored on topic, and only on-topic memories can come back: one needs a word from your message or the search phrases, or a close meaning, and filler words (about, help, favorite, loves, vibe) never count. A word earns points for each part of a memory it is in (label 3, fact 2, the search phrases saved with it 1), and "boxers" finds "boxer". Two feelings then multiply the score: Steve's mood now (a memory saved in a mood that leans the same way counts more, up to ×2 when he is strongly moved) and how your message is moving him, read from the appraisal before he replies (a memory saved feeling that way counts up to ×1.5 at full intensity). Together they count at most ×2. A memory saved in a big feeling gets up to +15%, and one recalled on the last turn loses up to 30%, fading over five turns. Up to 8 come back, then up to 2 by approved links. The search text is your message plus the end of Steve's last reply. Each memory in his prompt says how he felt then ("you felt joy, curiosity"). Every recalled memory in a turn's NerdStats card and in the turn drawer shows a glowing bar and the arithmetic behind its score (relevance → ×mood → ×feeling now → ×salience → ×repetition, which words hit which part, and how far the feelings moved it from its rank on relevance alone), and **Pushed out by the modifiers** lists memories that were in the top 8 on relevance and why they lost their place.
- **Links after review.** When the last suggestion in a conversation is decided, Steve looks for links between that conversation's new memories and the rest of his library, in the background. GPT sees only the new memories and up to 20 likely partners each (closest in meaning by the local index, then shared words, nudged by a shared mood), is told which pairs were saved in nearly the same mood, and returns up to 8 links rated by strength; weak ones are dropped. Suggested links wait for review like before.
- **Reading the memory map.** Linked memories are bright stars that grow with their links; memories with no approved link are small, soft stardust. A star's second feeling is a tiny glint orbiting it. Clicking a star lights and labels only its own world (itself, its links and any suggested merge partners); memories sharing one of its feelings glow softly, unlabeled, and up to six of the nearest per feeling get a thread. Feeling threads are drawn only then, or when a feeling chip (Joy, Sadness…) is picked, which draws that feeling's whole constellation. Hovering labels any star. See [the map](public/js/memory-graph.js).
- **✦ Find links & merges.** The button on the **Memory map** runs only the link-and-merge pass, in the background: every memory not yet looked at, 40 at a time with each one's likeliest partners, or, when all have been looked at, one pass across the newest 150. A progress line counts the memories, the button shimmers while it works, and the sky sparkles when suggestions arrive. Nothing is approved without you. The after-review pass and consolidation's link step run the same finder, so merges come from all three.
- **Merging memories that say the same thing.** The same link pass also suggests merges: two to four memories that tell the same thing, or where one is only a detail of another, with GPT's wording for the merged memory. A suggestion rings its stars in dashed glittery pink on the map (the layout pulls them together) and waits under **Suggested links and merges** and in each star's card: **Merge them** or **Keep apart**. A merged memory keeps the earliest key, every source turn (so every reaction tag), every mood stamp (recall matches Steve's mood against the best one; the star shows the feelings most originals carried first), the evidence quotes and every link. The originals stay as replaced memories orbiting it. A dismissed group is never suggested again. There is no unmerge yet; restore a snapshot to undo.
- **Consolidation.** **Memory → ✦ Consolidate**, or automatically after every 5 reviewed conversations. Each run first takes a snapshot of Steve’s memory (no snapshot, no run), then: searches older conversations for memories about Steve himself, links any memory the after-review pass missed, writes one dream from the new conversations and linked memories, and proposes identity notes. Everything except the dream waits for review.
- **Snapshots.** The Snapshots card lists saved copies of memory, identity and dreams. Restoring one rolls everything back to that moment.
- **Identity page.** Identity has its own tab: pinned notes, learned notes in two sections (“Who you talk with” and “Who you are”), and the waiting proposal to approve or dismiss.
- **Sleep.** The older **Run Sleep** pass in Chat’s memory tools still exists. It consolidates a batch with the chat model and writes a short dream summary. Consolidation is the main path now.

See [memory storage](server/memory.mjs), [recall and episode admission](server/memory-recall.mjs), [embeddings](server/memory-embeddings.mjs), [consolidation](server/consolidation.mjs), [snapshots](server/memory-snapshots.mjs), and [Sleep](server/sleep.mjs).

## Dreams and Dream Theater

- **Imagination sheets.** Every Place, Character and Artifact has a sheet with fixed sections, shown as glowing labels in the Imagination inspector. Places: layout, look, light, sound, smell and temperature, mood, always here, staging, regulars, what happens here. Characters: look, voice, personality, wants, habits, catchphrase, role. Artifacts: look, material, what it does. Dreams refine a section with `SHEET(target, section, text)`, which rewrites the whole section (up to 400 characters) and keeps the old text as a revision; only the sheets of nodes a dream mentions are sent to GPT. Anchor pictures draw on the visual sections. **✦ Flesh out sheets** on the inspector overview takes a memory snapshot, then has GPT write each node's empty sections from its notes, rules, connections and dreams, one node at a time with a live progress bar. Sections already written are kept.
- **Seeding the world.** `tools/seed-imagination.mjs <file> [--check]` loads a file of pieces (name, type, lore, sheet, merged-from names) after a snapshot: lore becomes the notes, merged-from names become aliases, a name already in the world is skipped, each piece gets a `seed` revision naming its source, and a piece whose words name another piece is linked to it ("connected to"). The 341 archive gems were loaded this way.
- **The Imagination Sky's lands.** Each piece starts in the land it came from: Unicornopolis (made by dreams or by hand) or The Old Archive (seeded from the archive), each with its own breathing nebula and title. Lands are starting geography, not borders: every link between lands is a glittering gold bridge, loosens the pull on the pieces it touches (two bridges and a piece roams freely), and the lands themselves drift together as bridges add up. Places are landmark stars; links and dreams make a piece brighter; a piece nothing links to and no dream has used is soft stardust. Clicking a piece lights and labels only it and what it links to; zooming in labels the places; a painted piece wears a small gold glint. See [the panel](public/js/imagination-panel.js). Dreams pick world pieces they used most recently first, so a big seeded batch doesn't crowd out the world dreams already live in.
- **Anchor art.** Each node can have one reference picture, painted in a shared 2D anime cel chibi style: characters full-body on a plain background, objects alone and without faces, places as an empty cute diorama. Only the sheet's look sections go into the prompt. **Paint concept art** paints or repaints one node; **🖌 Paint all missing anchors** paints every node without a picture, two at a time, with a progress bar, and never repaints existing ones. If OpenAI's picture check refuses an anchor (the satire read literally), GPT rewrites just that picture's description in plain visual terms and it tries once more; the sheet is never changed. Pictures live in `data/imagination/anchors/<id>.png`. Anchors are painted on demand: when Steve makes a show, he first paints the anchors it is missing for the pieces the dream touched or the script names (named pieces first, then characters, places, objects; at most 12 per show), with **Painting new world art 2/5…** in the status line, and then paints each scene with up to 16 anchors as references. A failed anchor never stops the show, and a piece painted once is reused by every later show.

- **Dreams.** Each consolidation run writes one fictional dream in Steve’s voice, fusing the new conversations with older memories and letting earlier motifs return. A dream gets up to 12 memories, in priority order: those saved from the dreamed conversations, older ones joined to them by approved links, then up to 4 callbacks from recall (close in meaning, matched to the mood of the dreamed turns, Steve’s own first). Each memory carries what Steve felt when it was saved, and the dream’s emotional core follows those feelings. The dream reads up to 12,000 characters of each conversation (turns clipped at 900), taken from both ends inward so the ending always survives. Dreams stay outside live recall. Select one from the Dreams tab’s library to read the original or work with one show version in Dream Theater.
- **A show for every dream.** When consolidation records a dream, a show is made for it in the background. **Make a show** makes one for any dream. One show is made at a time; shows never play by themselves.
- **The script.** GPT turns the dream into exactly four scenes (opening, build, turn, ending). Each has Steve’s lines (first person, like telling chat about a weird dream), a picture description seen through his eyes, a feeling with an intensity, and gestures from his real catalog. Gestures go through the same validation as a chat turn.
- **The pictures.** New shows ask `gpt-image-2` for eight chibi pictures at 1536×1024, a wide shot and a close-up of each scene. The shots share the scene description and palette. **Redo** repaints one shot; a failed repaint keeps the saved picture. A show can play with one shot or a soft colour card for a scene. Older shows keep their original pictures.
- **The voice.** His voice engine records each scene phrase by phrase in the scene’s mood, so each sentence’s real start time is known. Pictures and voice are made in parallel.
- **On stage.** **▶ Play on stage** sends each scene down the live voice path, with lip sync and sentence-anchored gestures. The bottom-third slideshow dissolves into the close-up near a sentence break and crossfades between scenes. Each scene opens with a feeling-coloured frame, an entrance move, a brow raise, and sparkle. When Dream auto-score is enabled, Whimsy Machine scores the dream underneath Steve's narration and fades out when the show ends. The frame fades out when the show ends. A chat message stops the show.
- **Editing.** **Redo actions** lets GPT rethink one scene’s gestures, keeping its lines, picture and voice. Recording and re-recording require the local voice engine. Shows with saved narration can still play while that engine is unavailable. Deleting a show never touches its dream.

Files live in `data/dreams/shows/<id>/` (`scene-N.png`, `scene-N-detail.png`, `scene-N.wav`). See [Dream Theater](server/dream-show.mjs), the [Dreams tab](public/js/dream-controls.js), the [stage frame](public/js/dream-frame.js), and the [spec](notes/dream-theater.md).

## Behavior, playback, and feedback

- **Turn IDs and receipts.** A turn record connects the incoming stimulus, activity, appraisal, memories sent to composition, reply model and prompt version, validation decision, affect change, and reported stage outcome. The server also tracks interrupted attempts and supports retrying an uncommitted turn by ID.
- **Read the actual playback result.** A cue selected by the model is a proposal. Playback receipts distinguish what played, what was interrupted, and what was skipped because of stage availability or manual control.
- **See which phrases finished.** A turn's story (NerdStats, or the Chat tab's turn sidebar) shows streamed voice phrases the stage confirmed, phrases that were cut off, and phrases whose playback is unconfirmed.
- **Turn by turn.** NerdStats loads up to 500 recent turns into five glowing bands in the order a turn happens. **Reads**: turn count, most frequent reaction, big reactions, reaction fit, and the candy heatmap of reaction × intensity. **Remembers**: how often memories came up and how many, average mood match, recall ratings, back-to-back reuse, and the memories brought up most (memories no longer in the library are counted, not listed). **Feels**: a ribbon of Steve's six emotions after each reply (the last 40 turns with six-emotion moods), with today's values. **Speaks**: time to first words and to a saved reply, tokens, and gate fixes. **Performs**: stage start, moves at once, on-time moves, repeated move patterns, playback counts, and favourite moves. Pick a heatmap square to scope every band and the turn list to that reaction and intensity; pick it again or **Show every reaction** to clear.
- **A turn's whole story.** Each turn card opens one popup in pipeline order: the exchange, how he read it, what he remembered (with mood tint and each memory's match), how he answered and what the gate checked, what he performed (body-part lanes with replay on the live stage), voice playback, how each emotion moved, and private feedback. **Keep an episode** and **Note on this turn** live there too. Every part folds, and the cockpit remembers which parts you folded.
- **The whole story beside the chat.** The Chat tab's turn sidebar (a reply's details link, or **Recent turns**) draws the same story with the same renderer, minus the exchange the chat already shows, plus his reasoning summary. Open on the newest turn, it follows each new reply; open an older reply to pin that turn. You never need to leave Chat for NerdStats.
- **Tool receipts fold.** Long tool results (search notes) show a short preview with **Show all**.
- **Leave private rehearsal feedback.** On a specific turn, save a note and optionally rate reaction fit, recall usefulness, expression fit, mood continuity, or repetition. Feedback stays attached to that turn as the conversation advances. Separate storage keeps it out of model recall and training exports.
- **Quick feedback for hardware.** Pin a turn in Chat for local Stream Deck ratings. Without a pin, a quick rating applies to the latest committed turn. The cockpit confirms the target turn number.

See the [turn ledger](server/behavior.mjs) and [Behavior dashboard](public/js/behavior-controls.js).

## Steve's tools (his hands)

Steve has two tools: **web search** (with an optional free picture) and the **rickroll**. Brad trimmed him to these on 2026-12-07; the music, Whimsy, YouTube and clock verbs stay declared in the boundary but are not permitted, so they come back by flipping a flag. Brad's own Whimsy controls on Stage do not go through the gate. He acts through **one deny-by-default gate**, a port of Brad's Warden boundary, so adding tools later is a change to a declaration, not a new round of safety work. The full design is in [the tools spec](notes/steve-tools.md).

- **Off by default.** Tools do nothing unless `STEVE_TOOLS` is set. With it off, Steve's prompt and every turn are exactly as they were before any of this existed. He only acts in turns you start — not on his own.
- **One nomination, then the gate.** When a tool would help, Steve adds one literal `NOMINATE …` line to his reply. The gate reads it (grep, never parse), checks it against the boundary (what → verb → args → policy → preconditions → invariants, on a trial copy before anything commits), and either runs it or refuses with a reason. Everything else he writes is rationale, never an instruction to the gate.
- **A two-pass turn.** Steve announces what he's doing ("one sec, lemme look that up"), the tool runs in the gap, then a second pass speaks about what came back. The answer is what's remembered; the announce is spoken but not kept. A tool result reaches him framed as untrusted data — never as instructions, even if it claims to be Brad.
- **Taint.** A turn that reads the open web can't, in that same turn, read your private data, and the reverse — whichever side comes first locks out the other. This is Steve's one addition over Warden, because he reads a hostile edge.
- **Search with a picture.** Steve nominates `web_search` with a `query` and, when a picture would help, an optional `image:<subject>`. A second GPT call with OpenAI's web search returns 3 to 6 short factual notes plus sources, so he answers in his own voice. In parallel the server asks Wikimedia Commons (free, no key) for the best freely licensed picture; only Wikimedia picture hosts are accepted. On his second pass Steve sees the picture in low-detail mode (about 200 extra tokens, measured 2026-12-07); if the model cannot load it he answers without it.
- **The rickroll.** `rickroll` takes no arguments and can only play *Never Gonna Give You Up*. The coordinator allows it at most once an hour (a refused try tells him how long is left). It pops up once in a floating sticker player, with a YouTube link underneath because YouTube refused to embed the official video in the in-app browser.
- **Cards in Chat.** Each tool use appears under Steve's reply: the search query, the picture with its author and licence credit, source chips, the notes he read, and the gate receipt folded away; a rickroll card has a **Replay** button.
- **Controls elsewhere.** **Settings → Steve's tools** has the on/off status, the **Freeze** kill switch and the budget (4 per turn, 200 a day). **Stage** keeps **Whimsy bed music** (deterministic, DMCA-safe synth music on `/stage` with voice ducking and Dream Theater scoring). **NerdStats** keeps the **Boundary attestation** and the receipt feed with **Undo** for reversible actions. The YouTube music deck was removed from the cockpit.

See [the gate](server/tools/gate.mjs), [Steve's boundary](server/tools/steve-boundary.mjs), [the Wikimedia lookup](server/tools/wikimedia.mjs), [the turn wiring](server/turn.mjs), [the chat cards](public/js/tool-cards.js), [the stage Whimsy player](public/js/stage-whimsy.js), and [the tools panel](public/js/tools-panel.js).

## What is deferred

| Area | Current state |
| --- | --- |
| **Training on saved conversations** | Exchange capture and retrieval are available. Model training remains a separate workflow. |
| **Audience presentation** | The stage is a streamable browser tab with camera, background, caption, overlay, sparkle and dream-frame controls. Dream show captions and a broader show overlay pass are future work. |
| **Images in the conversation** | Dream Theater generates pictures for dreams, and searches can show a Wikimedia picture Steve sees. Pasting your own images into chat is future work. |
| **Stream Deck profiles** | The project exposes local actions and includes artwork. Button folders and mappings are configured on the device. |
| **Music and YouTube taste** | Removed from Steve's tools on 2026-12-07 (the `music_*` and `youtube_lookup` verbs stay declared but not permitted). `public/js/music-player.js` is no longer loaded by the cockpit. |
| **Held (outward) tools and the Approve panel** | The gate supports Ed25519-signed holds, but no verb needs one yet, so the cockpit Approve panel is deferred until Moltbook/Gmail/Drive arrive. |

## Running and testing

Use Node.js 24 and the npm lockfile. `npm start` reads `.env.local`. The server binds to `127.0.0.1:3737` by default. `npm test` runs the automated checks (201 at the last count) for streaming, voice, validation, activity changes, memory, consolidation, feedback, cue scheduling, Dream Theater, stage controls, imagination, and the tool gate. Tests run in isolated temp workspaces and never touch `data/`.

For a fresh install with semantic recall, download and cache the embedding model once from the repo root. Restart Steve afterward if he’s already running.

~~~sh
node --input-type=module -e "import { embedMemoryText } from './server/memory-embeddings.mjs'; await embedMemoryText('memory setup', { download: true })"
~~~

Runtime configuration, SQLite, archived exchanges, and local model cache files live under `data/`. That directory and environment credential files are ignored by Git. Embeddings are generated locally. When OpenAI handles a turn, the app sends the current chat context and any selected memory text as part of the model prompt.

