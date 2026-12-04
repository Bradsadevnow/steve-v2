# Steve’s reaction and performance plan

Steve keeps one identity, conversation, and memory across activities. An activity gives him something to do with the host. His reaction to the current moment, his ongoing mood, and the cue currently playing onstage are three separate things the cockpit can show.

## The turn

1. A chat message or starter card arrives with its activity, run, and context IDs. Steve gets the situation and his current mood.
2. **Before composing dialogue**, Steve chooses a canonical reaction ID and intensity. He can supply a few specific words that describe what just happened. Those words help narrow the lookup.
3. Use the same reaction ID in three places. Search the expression registry for all cues in the selected family and rank the closest matches first. Look for memories that match the topic and reaction. Read the reaction’s typical mood influence for the final affect proposal.
4. Steve composes one reply, chooses any cues and their timing, and proposes a mood shift. The server validates cue IDs and timing, applies the bounded mood shift, and passes the approved performance to the stage. The stage reports what played, what was interrupted, and what was skipped.
5. Record the appraisal, recall results, cue choices, playback outcomes, and mood change against the turn. Those records support later tuning and metrics by activity.

## One taxonomy, three consumers

Start with **Happy, Amused, Excited, Surprised, Curious, Confused, Annoyed, Angry, Nervous, and Sad**. Give families and specific reactions stable IDs, plain-English definitions, and searchable aliases. For example, `happy.pleased_you_agreed` describes the situation, while `small_smile` and `satisfied_nod` describe physical actions that can express it. Choosing Happy returns all supported Happy cues. A specific reaction ranks the best matches within that group. A cue can belong to more than one family.

A memory carries the same reaction ID alongside the topic and its source. SQLite owns the source record and approval status. A search index can retrieve approved facts and explicitly kept episodes, including fictional bits labeled as callbacks. A deck joke can come back as a joke through its source card and round. Binned exchanges stay out of the recall index. Superseded facts drop out of lookup. Past records without a reaction label can still be found by topic.

The registry describes typical mood influence. For example, surprise can raise Energy while Outlook depends on what surprised Steve. The existing server limits still govern the proposed shift. A tag describes Steve’s reaction to a moment.

## Ambient movement and explicit cues

| Current field | Cockpit name | Ambient behavior |
| --- | --- | --- |
| Valence | **Outlook** | Opens or softens resting posture and expression. |
| Arousal | **Energy** | Changes the pace and size of breathing, sway, and idle movement. |
| Irritation | **Edge** | Adds guarded gaze and subtle brow and shoulder tension. |

Map the existing values to those names at the cockpit and stage boundary. The existing stats already feed the turn prompt, appear in Diagnostics, are recorded with source information, and ease 18% toward baseline per turn before the next bounded shift. Sleep restores baseline. The stage will ease toward the latest values locally so ambient movement remains smooth between turns.

Explicit cues play over that baseline, then fade out. A glance can overlap a hand gesture. Two competing arm cues play in sequence. Voice owns the speech mouth shapes while audio plays. Use actual playback start to time cues when stage voice is enabled, and turn phases when it is off. A manual override or **Stop cues** cancels the current performance and its queued gestures. Start with procedural face, gaze, and bone motion, then reserve authored clips for moves such as a slow clap that benefit from precise contact and timing.

## Cockpit and activity layout

- **Chat and Premise Deck.** Keep one small reaction label on a reply. Expand it to see the pre-response reaction, recalled source, selected cues, playback status, and mood change. Keep **Stop cues** within reach of live chat. The stage reports playback before the cockpit calls a cue **Played**.
- **Settings → Stage & poses.** Browse the entire reaction family by face, gaze, and body. Pick an intensity and explicitly test a cue onstage. Show the active manual pose and current performance separately from Steve’s mood.
- **Memory & Identity.** Filter by reaction and activity. Show why a memory surfaced and link to the exchange, card, or round it came from.
- **Conversation Starters** is a working name for a broader deck. Debate cards can still give Steve a position to defend. Questions and strange situations can open a shared riff. Rehearsal cards can have operator-only expected reactions so you can compare what Steve actually picks. Preserve activity, run, and card provenance across these formats.

## Phases and checkpoints

| Phase | Build | Proof in rehearsal and impact |
| --- | --- | --- |
| **1. Registry and ambient mood** | Define the shared reaction IDs and a dozen cues. Connect Outlook, Energy, and Edge to ambient movement. Add a basic family picker in Settings. | Audition the whole Happy group and see three distinct idle changes onstage. Affects the catalog, cockpit labels, and stage animation. Existing stored mood fields provide the starting values. |
| **2. Multi-cue stage playback** | Add a small scheduler for layered face, gaze, and body cues. Add **Stop cues** and playback receipts. Test with fixtures and manual controls. | Play a glance and hand beat together, then interrupt the next queued move. Check a clip transition and both voice states. Affects the stage and cockpit commands. The current single-pose path can serve as a fallback during rehearsal. |
| **3. Steve picks before he replies** | Add the appraisal step to the live turn. Pass the selected reaction to cue search, existing memory lookup, and the affect rules before composition. Add the expandable turn details. | Verify the chosen reaction was available to all three lookups before dialogue started. Compare time to first text and first audible word against the current system. Affects the live turn and adds a model step, so pause for a timing check before expanding adoption. |
| **4. Reaction-aware long-term recall** | Add a rebuildable vector index over approved facts and kept episodes. Start with topic similarity plus shared reaction tags. Compare an additional emotion vector if tags miss useful matches. Add Memory & Identity filters and recall reasons. | Rehearse topic-only recall against topic plus reaction. Record which made a better callback, and check that superseded facts and binned exchanges stay out of results. Affects recall and adds an index. The existing lookup is the fallback while the index builds or recovers. |
| **5. Expand the deck and cue library** | Try Conversation Starters with debate, open questions, and situations. Grow toward roughly 100 cues from the reactions that are missing in rehearsal. | Run a round of each starter type, compare reaction choices, and verify that records still group by activity, run, and card. Affects the deck and catalog. Audience presentation gets its own pass after the performance feels right. |

The first two phases give you something visible to tune onstage before the live conversation has to wait for an appraisal. Review the result and the tradeoff at each checkpoint before moving on.
