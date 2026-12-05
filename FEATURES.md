# Steve v2 features

Steve is a local AI co-host you can chat with, give a ridiculous position to defend, and watch react on a 3D stage. The cockpit is where you operate the show. The stage is the separate browser view you can capture for the audience.

## Cockpit at a glance

| Tab | What you can do |
| --- | --- |
| **Chat** | Talk to Steve, draw a starter, check his mood, and leave rehearsal notes. |
| **Starters** | Choose a format, pick topics or draw order, edit cards, and look up recent questions. |
| **Reactions** | Test an expression, build a sequence, and see what the stage played. |
| **Memory & Identity** | Browse saved facts and episodes, review memory proposals, and read Steve’s identity notes. |
| **Behavior** | Inspect turns, compare reactions across activities, and review feedback and timing. |
| **Settings** | Set up the local model, choose stage options, and open diagnostics. |

## Chat and model behavior

- **One continuous conversation.** Activities supply a premise, objective, or rules for the current exchange. Steve keeps the same identity, short-term history, long-term memory, and running mood across activity changes.
- **Live text streaming.** The cockpit shows Steve’s dialogue as it arrives. The model proposes structured dialogue, a base pose, an affect shift, optional expression cues, and memory nominations. The server validates those fields before applying the result. It has fallback behavior for failed calls and malformed proposals.
- **Thinking on demand.** The Thinking toggle works independently of the selected activity. With the OpenAI provider it changes the requested reasoning effort. If the local model exposes a thinking stream, the cockpit shows it in a separate panel.
- **Two chat providers.** A configured OpenAI key selects `gpt-5.6-terra` for chat. Without that key, chat uses the configured OpenAI-compatible Unsloth endpoint and falls back to context-based recall. The endpoint can be tested and its advertised models detected in Settings.
- **Browser microphone input.** **Mic** uses the browser’s speech recognition where supported. Start it to dictate into the chat field, then press it again to send. Steve’s stage audio is a separate feature.
- **Exchange controls.** **Save for training** stores a local review copy with activity and generation references, then clears the active exchange. **Bin exchange** clears it without creating that training copy. Both actions leave structured turn observations and private feedback available. Internal receipts can still hold details from a binned exchange.
- **Conversation budget.** The default is 10,000 estimated conversation tokens, adjustable in Settings. A short conversation uses the history it has. When the budget fills, older messages fall out of the prompt window and stay in local storage.

See the [turn pipeline](server/turn.mjs), [model providers](server/llm.mjs), and [cockpit controls](public/js/controls.js).

## Conversation activities

### Open Conversation

Type a message or dictate one and start talking. After a starter, your next message is ordinary chat, with Steve’s opener still in the conversation.

### Ask a question

- The shipped banks contain **300 questions across 12 topics**, including technology, gaming, governance, space, and conspiracy theories.
- Choose the topics in **Starters**. The deck draws from enabled cards without repeats until it runs out.
- **Draw** in Chat gives Steve the first move. He gets the card as context and opens with a quick beat and a question in his own words. Chat shows his opener, and **Recent questions** in Starters keeps the original card text.
- **Manage cards** supports adding, editing, disabling, and deleting questions. Updates apply after a deck reset.

### Defend a Position

- The shipped deck contains **66 premises**. Set **Test order** for repeatable rehearsals or **Shuffle** for a surprise.
- Steve pitches the selected position with conviction. Push back, add a detail, or move on in Chat. **Set twist** adds a detail to the next repeat of that opener.
- **Starter controls** keeps the last draw, **Repeat opener**, and **Reset deck**. **Draw next** advances the deck.
- The deck editor supports adding, changing, disabling, and deleting premises. The deck uses the version it started with until reset.

The same activity identifiers follow a turn into receipts, archived exchanges, and memory sources. The activity registry gives new activities a place to define their own start behavior and actions. [Activity registry](server/activity-registry.mjs) · [Question deck](server/starter-deck.mjs) · [Premise deck](server/premise-deck.mjs) · [Activity records](notes/activities.md)

## Reaction, mood, and expression

| Term | What it means in Steve |
| --- | --- |
| **Appraisal** | How Steve reads the current moment. The OpenAI appraisal asks for a primary reaction, a distinct secondary reaction, and two search phrases before composition. |
| **Appraisal intensity** | How strong the primary reaction feels on a 1–5 scale. |
| **Affect** | The persistent values for Valence, Arousal, and Irritation. They carry forward, drift toward their baseline, and take bounded changes when a turn commits. |
| **Expression cue** | A physical gesture or facial beat that can play over the base pose. Its intensity is set separately from appraisal intensity. |

- **Eight live reaction families.** Happy, Amused, Surprised, Curious, Confused, Annoyed, Nervous, and Sad. The primary reaction contributes to affect and informs the reply. The secondary reaction widens recall.
- **72 authored expressions.** Each live family has nine cues across Quiet, Conversational, Big, and Signature bands. Supplemental cues are also available for rehearsal. An appraisal can be intense and still produce a restrained cue.
- **Body-part index.** Filter Reactions by region or reaction family. The reply model sees the full catalog grouped by main body part, with the other regions each cue moves listed alongside it. It can choose across reaction families or leave the cue list empty.
- **Cue rehearsal.** Pick a cue and set its intensity, or schedule up to six cues together and in sequence. Replies use the same stage limit and support relative timing for successive or simultaneous beats.
- **Layering and interruptions.** Compatible body regions can animate together. When cues overlap on a region, the scheduler spaces them out. You can stop a performance or take over with a manual pose. The stage reports played, interrupted, and skipped outcomes back to the cockpit.

See [appraisal](server/appraisal.mjs), the [reaction registry and scheduler](server/reactions.mjs), and [stage receipts](server/stage-performance.mjs).

## 3D stage and operator controls

- **Separate avatar view.** `/stage` renders the VRM with Three.js. `/controls` is a separate cockpit, so rehearsal notes and diagnostics stay off the stage view. The optional stage chat overlay can show dialogue.
- **Base poses.** Nine presets include Neutral, Happy, Thinking, Confused, Scared, Excited, Speaking, Laughing, and Annoyed. Timed impulse poses can return to the previous or sticky pose.
- **VRMA and procedural motion.** Matching VRMA clips crossfade on the stage. Poses without an authored clip use procedural posture and motion. Speaking, Laughing, and Excited clips ship with the project.
- **Stage composition.** Choose face, bust, waist, or full-body framing. Switch backgrounds, including keyed colors or transparent, and toggle captions, the chat overlay, blinking, idle motion, or VFX.
- **Mood shapes the idle.** Valence changes resting chest posture and adds a slight smile at higher values. Arousal changes the pace and size of procedural movement. Irritation reduces idle eye drift and adds brow and shoulder tension. The cockpit meters explain these effects when hovered or focused.
- **Mood Demo.** Press **M** on the stage to open sliders and preview the neutral idle. **Reset baseline** restores the preview defaults. **Return to live** or **Esc** restores the latest live state. The demo affects only that stage tab.
- **Stream Deck hooks.** The Windows launcher opens the cockpit and stage. Local actions can select a camera, trigger a cue, toggle microphone input, or record an appraisal rating. The repo includes Stage and Push to Talk artwork. Physical button assignments belong to the operator’s Stream Deck profile.

See the [VRM runtime](public/js/vrm-runtime.js), [VRMA drop-in guide](public/animations/README.md), and [stage Mood Demo](public/js/stage-mood-demo.js).

## Memory and identity

- **Pinned and learned identity notes.** Pinned notes carry through conversations. Learned notes have a separate history and can develop through Sleep. Both are visible under **Memory & Identity**.
- **Facts need review.** Steve can nominate material from an exchange. The operator can approve or reject proposals, add a fact directly, correct an existing fact, or retire one. Exact normalized duplicates can merge source references. Corrections can supersede a previous version.
- **Episodes come from real turns.** Use **Keep an episode** in a committed turn’s details to write a short summary worth recalling. It keeps the underlying turn and activity references. If its only source is binned, it becomes ineligible for recall.
- **Search the library.** Filter by keyword, day, reaction, activity, or record type. Open a saved fact or episode to see its sources and recent recall.
- **Local meaning search.** SQLite holds the library. The optional local MiniLM embedding model and sqlite-vec add semantic similarity. Keyword recall works when the index is missing or unavailable. The turn trace shows which retrieval path was used.
- **Two angles on recall.** The system reserves up to seven places for primary-reaction memories and three for secondary-reaction memories. A relevant untagged fact can fill available context space on the primary side. Relevance gates the results, recall prefers different source exchanges, and recently used memories lose some ranking weight. Selected snippets share an estimated 600-token budget.
- **Sleep.** **Chat → Memory tools → Run Sleep** consolidates a batch with the same model as chat: `gpt-5.6-terra` when the OpenAI key is set, the local Unsloth model otherwise. If the call fails or the reply is cut off, nothing changes. It can propose facts, update learned notes, and write a dream summary. Dreams stay outside live recall. Auto Sleep is optional and off by default.

See [memory storage](server/memory.mjs), [recall and episode admission](server/memory-recall.mjs), [embeddings](server/memory-embeddings.mjs), and [Sleep](server/sleep.mjs).

## Behavior, playback, and feedback

- **Turn IDs and receipts.** A turn record connects the incoming stimulus, activity, appraisal, memories sent to composition, reply model and prompt version, validation decision, affect change, and reported stage outcome. The server also tracks interrupted attempts and supports retrying an uncommitted turn by ID.
- **Read the actual playback result.** A cue selected by the model is a proposal. Playback receipts distinguish what played, what was interrupted, and what was skipped because of stage availability or manual control.
- **Review history.** Behavior loads up to 500 recent turns. Select a heatmap cell to drill into a reaction and intensity.
- **Compare patterns.** The reaction heatmap counts turns per family and intensity. Its cells drill into the corresponding turns. The dashboard also summarizes mood, playback, repeated cues or recalled items, validation, token use, and timing from first text through confirmed stage start.
- **Leave private rehearsal feedback.** On a specific turn, save a note and optionally rate reaction fit, recall usefulness, expression fit, mood continuity, or repetition. Feedback stays attached to that turn as the conversation advances. Separate storage keeps it out of model recall and training exports.
- **Quick feedback for hardware.** Pin a turn in Chat for local Stream Deck ratings. Without a pin, a quick rating applies to the latest committed turn. The cockpit confirms the target turn number.

See the [turn ledger](server/behavior.mjs) and [Behavior dashboard](public/js/behavior-controls.js).

## What is deferred

| Area | Current state |
| --- | --- |
| **Steve’s speaking voice** | OpenAI speech and stage playback plumbing exist. The running app keeps stage voice paused. |
| **Training on saved conversations** | Exchange capture and retrieval are available. Model training remains a separate workflow. |
| **Audience presentation** | The stage is ready to capture as a browser view, with basic camera, background, caption, and overlay controls. A show-specific overlay pass is future work. |
| **Images in the conversation** | The project ships visual assets for the cockpit and stage. Image input and generation are future work. |
| **Stream Deck profiles** | The project exposes local actions and includes artwork. Button folders and mappings are configured on the device. |

## Running and testing

Use Node.js 24 and the npm lockfile. `npm start` reads `.env.local`. The server binds to `127.0.0.1:3737` by default. `npm test` runs the automated checks for streaming, validation, activity changes, memory and feedback, cue scheduling, and stage controls.

For a fresh install with semantic recall, download and cache the embedding model once from the repo root. Restart Steve afterward if he’s already running.

~~~sh
node --input-type=module -e "import { embedMemoryText } from './server/memory-embeddings.mjs'; await embedMemoryText('memory setup', { download: true })"
~~~

Runtime configuration, SQLite, archived exchanges, and local model cache files live under `data/`. That directory and environment credential files are ignored by Git. Embeddings are generated locally. When OpenAI handles a turn, the app sends the current chat context and any selected memory text as part of the model prompt.

