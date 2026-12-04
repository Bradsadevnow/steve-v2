# Steve’s reaction and performance plan

Steve keeps one identity, conversation, and memory across activities. An activity gives him something to do with the host.

- **Reaction** is Steve’s immediate appraisal of an event.
- **Affect** is his slower-moving, persistent internal state.
- **Expression** is how the reaction manifests physically.
- **Delivery** is how the reaction manifests vocally.

The four share the canonical reaction vocabulary. Each has its own role in a turn.

## Next build

1. **Build and rehearse the movement families.** Develop the expression table one family at a time. Use the same cue IDs from Reactions and the Stream Deck. Verify individual cues, overlaps, interruptions, and return to ambient mood before adding model selection.
2. **Wire one observable turn end to end.** Give the turn an execution ID when it starts. Reuse Terra, the reaction families, the current recall lookup, and the stage scheduler. Appraise the current event before writing the reply. Start the context-only memory search while appraisal runs, then apply the bounded reaction ranking to relevant candidates. If appraisal is unavailable, stream the ordinary reply and use context-only recall. Keep the activity context from the start of the turn through commit. Use the same turn ID for the trace, playback, and later feedback.
3. **Use the approved result once.** Commit dialogue, selected reaction, recall references, and one bounded update to Outlook, Energy, and Edge. Choose from the existing reaction family’s cues and send validated cues from that same commit. With voice paused, the stage can start them when the reply commits. Carry the turn ID into the playback receipt. Manual override and Stop cues retain control over playback.
4. **Add the compact Chat view and rehearsal notes below.** Build the sidebar and reply details from the same committed data the server sends to the stage. Let the operator make a private note during the exchange and attach optional feedback to a specific reply. Keep the composer usable throughout the turn and keep old messages readable when they lack the new fields.
5. **Tighten memory admission before a longer rehearsal.** Reuse the existing review and supersession flow. Check pending and active records for exact duplicates, record novel evidence once, and surface likely paraphrases for review. Run real conversations and inspect useful callbacks, wasted recall slots, and what compression loses. Use that evidence to tune recall and decide when richer indexing is worth adding. Leave Sleep scheduling and consolidation hooks parked.

**Rehearsal checkpoint.** Exercise an open chat, a card opener and follow-up, and a return to a topic from another activity. Verify that an unrelated memory with a matching reaction loses to the relevant one, repeated evidence resolves to one record while keeping its source links, and an aborted turn or reconnect produces no duplicate affect event or cue. Measure input to first text and reply commit to first played cue. The three-turn Terra baseline had 1.36–2.09 seconds to first text. Check the sidebar and expanded reply with the composer visible at narrow width.

**Rollback.** Keep the current text, single-pose, and context-only recall paths available while rehearsing. The rollout can fall back to those paths and hide the new details without deleting already captured sources or affecting activity history.

Images have the next integration slot after this pass. Stage voice is paused at the server. Keep Marin and the existing speech integration available for a later voice pass.

## The turn

1. A chat message or starter card arrives with its activity, run, and context IDs. Steve gets the situation and his current mood.
2. **Before composing dialogue**, Steve chooses a canonical reaction ID and intensity. He can supply a few specific words that describe what just happened. Those words help narrow the lookup.
3. Search the expression registry for all cues in the selected family and rank the closest matches first. Retrieve memories relevant to the situation, with at most a small boost for matching reaction tags. Read the reaction’s typical mood influence for the final affect proposal.
4. Steve composes one reply, chooses any cues and their timing, and proposes a mood shift. The server validates cue IDs and timing, applies the bounded mood shift, and passes the approved performance to the stage. A delivery direction can accompany the approved dialogue to Marin as a separate instruction. The stage reports what played, what was interrupted, and what was skipped.
5. Record the appraisal, recall results, cue choices, playback outcomes, and mood change against the turn. Those records support later tuning and metrics by activity.

## One taxonomy, three consumers

### Proposed eight families

These are the reaction families for the movement build. Use stable IDs across the expression table, affect, and recall.

| Family | What Steve is appraising |
| --- | --- |
| **Happy** (`happy`) | Something went well. Steve feels pleased, satisfied, or relieved. |
| **Amused** (`amused`) | Something struck him as funny. He might hide the laugh or lean into the bit. |
| **Surprised** (`surprised`) | An expectation just broke. He needs a beat to take in the twist. |
| **Curious** (`curious`) | He sees something worth exploring and wants to know what happens next or why. |
| **Confused** (`confused`) | A reference, rule, or claim hasn’t clicked. He’s trying to make it add up. |
| **Annoyed** (`annoyed`) | Something is grating on him. It can land as mild friction or a firmer pushback. |
| **Nervous** (`nervous`) | Something may go wrong. He’s bracing for the bit to miss or for himself to get caught out. |
| **Sad** (`sad`) | Something disappointing or painful landed. His energy drops or he withdraws. |

The eight-family proposal represents excitement through reactions with high Energy and stronger pushback through Annoyed with higher Edge. The current rehearsal registry also has `excited` and `angry`. Keep those IDs resolvable for existing cues and records when introducing the eight-family selection table.

Aim for **eight to nine distinct expression entries per family**. Cover quiet reactions that can sit under dialogue, readable conversational beats, and a few big reactions for moments that earn them. Mix face, gaze, head, hands, and body so compatible cues can layer. Intensity is adjustable per cue. A cue can appear in more than one family under one ID, so 64 to 72 family entries can reuse some movements. Start with Amused and use its rehearsal to settle the table format and test the Stream Deck binding.

Give specific reactions stable IDs, plain-English definitions, and searchable aliases. For example, `happy.pleased_you_agreed` describes the situation. `small_smile` and `satisfied_nod` are physical cues. Choosing Happy returns its full cue family. A specific reaction ranks the closest cues within that group.

### Amused movement table

Use this as the first rehearsal spec. The motion descriptions come from the proposed table. The settings and pairings are starting points to tune with Steve on camera. These cues use physical motion while stage voice is paused.

| Cue ID | Movement and when to use it | Intensity | Regions | Duration and motion | First overlap to rehearse |
| --- | --- | --- | --- | --- | --- |
| `subtle_smirk` | Visible asymmetric smile when a line earns a quiet acknowledgment. | Quiet · 0.38–0.62 | Face | 920 ms. Lift one corner and the brow, hold the smile, then release. | `satisfied_nod` |
| `amused_glance` | Sideways look with a smile when Steve shares a look with the host or camera. | Quiet · 0.40–0.64 | Face, gaze, head | 1,120 ms. Eyes lead a small head turn, then hold and recenter. | `lean_in` |
| `suppressed_laugh` | Pressed lips and slight shoulder movement when he’s trying to keep a straight face. | Quiet · 0.25–0.50 | Face, torso | 1,150 ms. Two small shoulder pulses, then settle. | `side_eye` |
| `knowing_grin` | Grin and small head tilt when he spots the setup or recognizes a callback. | Conversational · 0.45–0.75 | Face, head | 1,000 ms. Let the smile arrive just ahead of the tilt. | `open_palm` |
| `chuckle` | Brief laugh with rhythmic shoulder movement when a punchline lands cleanly. | Conversational · 0.45–0.75 | Face, torso | 1,250 ms. Two visible pulses, then release the grin. | `side_eye` |
| `disbelieving_laugh` | Head shake, grin, and open palm when an absurd escalation catches him off guard. | Conversational · 0.50–0.80 | Face, head, arms | 1,450 ms. Lead with the shake, then open the palm. | Test solo first |
| `burst_of_laughter` | Sudden laugh and quick head throw when a twist gets him immediately. | Big · 0.75–1.00 | Face, head, torso | 1,500 ms. Quick onset, then ease upright. | Test solo first |
| `uncontrollable_laugh` | Forward bend and sustained shoulder movement for a laugh that keeps going. | Big · 0.75–1.00 | Face, head, torso | 2,300 ms. Bend forward, pulse, then recover upright. | Test solo first |
| `failed_composure` | Try to straighten up and reset the face, then break into laughter again. Use for a second wave after a laugh. | Signature · 0.65–1.00 | Face, head, torso | 2,850 ms. Play the recovery attempt and the second break in one cue. | Test solo first |

All nine start in **Amused**. Each movement record carries its stable ID, label, compatible reaction family IDs, use description, default intensity and allowed range, affected regions, duration, transition and interruption behavior, and tested overlap partners. Set the default intensity at the midpoint of each trial range. The Stream Deck and Reactions tab can send the same ID with an optional intensity. Terra can read the same description and constraints when model selection is added.

Use a short release back to the live ambient pose on completion or Stop. A manual pose takes priority and cancels the full movement, including any upcoming beats. A cue reserves all of its affected regions for its duration. Start with the overlap pairs above and confirm they read well together in rehearsal. The stage scheduler now reserves all affected regions and plays timed beats. Existing `held_laugh` and `side_eye` IDs remain available.

The Stream Deck Neo **Steve → Happy** folder dispatches the same nine IDs as Reactions. Four cues and the original **Happy Pose** are under **More**. The cockpit provides **Stop cues**. Brad’s first rehearsal put **Hold Laugh** at the visibility floor, so Smirk and Glance got stronger holds and Glance gained a small head turn.

**Camera** sits after **Start Steve** on the Stream Deck. It switches the existing stage between **Body**, **Bust**, and **Face**. Face is also available in the cockpit. **Excited** moved into **More Poses** to fit the folder on the eight-key Neo.

### Happy movement table

Happy covers satisfaction, relief, and celebration. The rehearsal set uses a readable quiet end and builds up to larger arm movements. **Happy Moves** occupies the former Thinking key on the Stream Deck. Its **More** folder holds the three biggest moves. The original Thinking action moves to **More Poses**.

| Cue ID | Movement | Intensity |
| --- | --- | --- |
| `pleased_smile` | A visible warm smile and brow lift. | Quiet |
| `relieved_release` | A small breath-like lift, then the shoulders drop and the eyes soften. | Quiet |
| `proud_lift` | Chin up and a measured smile after earning a win. | Quiet |
| `grateful_bow` | A short bow with a smile for a thoughtful gesture. | Conversational |
| `eager_lean` | Lean toward the host and brighten at good news. | Conversational |
| `small_win` | A quick one-arm celebration. | Conversational |
| `open_celebration` | Both arms open wide for a shared win. | Big |
| `double_pump` | A two-beat celebration with both arms. | Big |
| `playing_it_cool` | Look sideways, sneak in a small celebration, then lift the chin and compose yourself. | Signature |

### Surprised movement table

Surprised covers both the fast startle and the slower moment when the twist sinks in. The Stream Deck folder sits on the **Steve** page in the former Confused slot, with the three biggest moves under **More**. The original Confused pose is in **More Poses**.

| Cue ID | Movement | Intensity |
| --- | --- | --- |
| `brow_pop` | Eyebrows and eyes lift for a quick reaction. | Quiet |
| `quick_look_up` | Eyes shoot up, then the chin follows. | Quiet |
| `startled_blink` | A sharp blink with a small shoulder flinch. | Quiet |
| `double_take` | A look away, a snap back, then the expression catches up. | Conversational |
| `little_recoil` | Draw back briefly and get your bearings. | Conversational |
| `wait_a_second` | One raised hand, a head tilt, and a beat to process. | Conversational |
| `startled_jolt` | Quick head and shoulder snap, then a settle. | Big |
| `hands_up_surprise` | Both hands come up with wide eyes. | Big |
| `slow_realization` | Look down to process, then straighten as the twist sinks in. | Signature |

### Curious movement table

Curious gives Steve ways to listen and invite the host to keep going. The Stream Deck folder uses the former Speaking slot under **More Poses**, with the last three cues under **More**.

| Cue ID | Movement | Intensity |
| --- | --- | --- |
| `inquisitive_tilt` | Tilt the head toward the speaker and hold. | Quiet |
| `sideways_study` | Let the eyes and head look aside for a moment. | Quiet |
| `listening_lean` | Settle forward with eyes still on the host. | Quiet |
| `go_on` | Offer one open-handed invitation and a nod. | Conversational |
| `following_nods` | Two light nods spaced across an explanation. | Conversational |
| `follow_that_thought` | Trace an idea with the eyes and one hand, then look back. | Conversational |
| `keen_interest` | Eyes brighten and the torso leans in. | Big |
| `tell_me_more` | Both palms open for a stronger invitation. | Big |
| `connecting_the_dots` | Study a detail off to one side, then recenter, lean, and nod as it clicks. | Signature |

### Confused movement table

These cues cover missing the reference, trying to make conflicting rules fit, and giving up. The new **Confused** folder takes the original Confused pose key’s slot under **Steve → More Poses**, with the last three cues under **More**.

| Cue ID | Movement | Intensity |
| --- | --- | --- |
| `confused_squint` | Narrow the eyes and pinch the brow when something does not add up. | Quiet |
| `uncertain_tilt` | Tip the head and hang on a beat. | Quiet |
| `processing_blink` | Pause, blink twice, and look forward again. | Quiet |
| `looking_between` | Look back and forth between two incompatible claims. | Conversational |
| `questioning_palm` | Turn one hand up while waiting for an explanation. | Conversational |
| `trying_to_parse` | Look down and count out two little beats with one hand. | Conversational |
| `confused_shrug` | Open both hands and raise the shoulders. | Big |
| `hold_on_reset` | Pull back and raise both palms to ask for a reset. | Big |
| `lost_the_plot` | Start a gesture, lose the thread, then give up with a shrug. | Signature |

### Annoyed movement table

Annoyed runs from quiet friction to firm pushback. The **Annoyed** folder uses the old Annoyed key in **Steve → More Poses**. Its **More** page also keeps the original **Annoyed Pose** action.

| Cue ID | Movement | Intensity |
| --- | --- | --- |
| `annoyed_stare` | Lower the chin and hold a level glare. | Quiet |
| `tight_lipped` | Press the lips together as the shoulders tense. | Quiet |
| `slow_side_eye` | Slide the eyes sideways and hold a frown. | Quiet |
| `impatient_beat` | Two short palm-down beats with small head ticks. | Conversational |
| `here_we_go_again` | An eye roll and head turn as the argument repeats. | Conversational |
| `firm_no` | A deliberate head shake with a held glare. | Conversational |
| `enough_gesture` | Lean in and give one firm raised palm. | Big |
| `fed_up_turn` | Draw back and turn away for a beat. | Big |
| `last_straw` | Let the stare hang, then hit one decisive palm beat. | Signature |

### Nervous movement table

Nervous covers anticipation, hesitation, and trying to recover after committing too far. The **Nervous** folder takes the old Scared key under **Steve → More Poses**. Its **More** page includes the original **Scared Pose** action.

| Cue ID | Movement | Intensity |
| --- | --- | --- |
| `nervous_lip_press` | Press the lips and drop the gaze while waiting on a laugh. | Quiet |
| `fidgeting_glance` | Check both sides quickly before looking forward. | Quiet |
| `bracing_breath` | Lift the shoulders for a held breath, then settle. | Quiet |
| `hesitant_start` | Bring up one hand to speak, hesitate, and lower it. | Conversational |
| `tentative_nod` | Give a small nod and a weaker follow-up while looking for reassurance. | Conversational |
| `checking_the_room` | Look from the host to the audience with a polite smile. | Conversational |
| `nervous_brace` | Hunch and draw the arms close to the body. | Big |
| `backpedal` | Pull back and raise both hands close to the chest. | Big |
| `act_natural` | Check the room, catch a flinch, then straighten into an overly polite smile. | Signature |

### Sad movement table

Sad gives Steve ways to show that something stung, a bit fell flat, or he feels left out. The **Sad** folder takes the former Laughing key under **Steve → More Poses**. The original Laughing action moves to **Steve → Happy → More**, alongside the Amused laughs.

| Cue ID | Movement | Intensity |
| --- | --- | --- |
| `soft_frown` | Let a small frown settle and hold. | Quiet |
| `eyes_drop` | Lower the eyes and dip the head. | Quiet |
| `quiet_sigh` | Take a small breath and let the shoulders drop. | Quiet |
| `slow_sad_nod` | Give one slow nod with a downcast expression. | Conversational |
| `downcast_turn` | Turn aside with the eyes lowered. | Conversational |
| `hands_fall` | Start a gesture, then let both hands fall. | Conversational |
| `heavy_slump` | Let the head and shoulders sink and hold for a beat. | Big |
| `fold_inward` | Close the shoulders, draw the arms in, and turn away. | Big |
| `trying_to_rally` | Raise the chin, sag again, then slowly meet the host’s eyes. | Signature |

The planned manual rehearsal library now has 72 authored cues across all eight families. Model selection can use those same stable IDs once the manual performance is tuned.

A memory can carry the same reaction ID alongside the topic and its source. SQLite owns the source record and approval status. A search index can retrieve approved facts and explicitly kept episodes, including fictional bits labeled as callbacks. A deck joke can come back as a joke through its source card and round. Binned exchanges stay out of the recall index. Superseded facts drop out of lookup. Past records without a reaction label can still be found by topic.

The registry describes typical mood influence. For example, surprise can raise Energy while Outlook depends on what surprised Steve. The existing server limits still govern the proposed shift. A tag describes Steve’s reaction to a moment.

## Memory safeguards

- **Relevance comes first.** Find candidates by the situation and meaning of the exchange. Apply a bounded reaction bonus only among relevant candidates. A match on `annoyed` alone cannot bring in an unrelated memory, and a more relevant memory remains eligible with a different or missing tag. Keep the original appraisal and the recall results visible in the turn trace so a repeated mood bias is easy to spot.
- **Reconcile before admitting a memory.** Check new proposals against pending and active memories. Start with normalized exact matches, then use semantic similarity to suggest paraphrases for review. When it is the same fact or episode, keep one record and attach the new evidence, including source turn, reaction, and activity context. A corrected fact follows the existing supersession path. Similar but distinct episodes remain separate, and ambiguous matches stay in review. Reprocessing the same source should leave the same memory and source links.
- **Consolidation hooks are deferred.** Revisit the handoff from Sleep to memory review and indexing once the recall path can be tested. When we return to congestion, measure pending work, the age of the oldest batch, and consolidation time before choosing how to schedule or limit it.

## Ambient movement and explicit cues

| Current field | Cockpit name | Ambient behavior |
| --- | --- | --- |
| Valence | **Outlook** | Opens or softens resting posture and expression. |
| Arousal | **Energy** | Changes the pace and size of breathing, sway, and idle movement. |
| Irritation | **Edge** | Adds guarded gaze and subtle brow and shoulder tension. |

Map the existing values to those names at the cockpit and stage boundary. The existing stats already feed the turn prompt, appear in Diagnostics, are recorded with source information, and ease 18% toward baseline per turn before the next bounded shift. Sleep restores baseline. The stage will ease toward the latest values locally so ambient movement remains smooth between turns.

Explicit cues play over that baseline, then fade out. A glance can overlap a hand gesture. Two competing arm cues play in sequence. Voice owns the speech mouth shapes while audio plays. Use actual playback start to time cues when stage voice is enabled, and turn phases when it is off. A manual override or **Stop cues** cancels the current performance and its queued gestures. Start with procedural face, gaze, and bone motion, then reserve authored clips for moves such as a slow clap that benefit from precise contact and timing.

## Cockpit and activity layout

- **Chat sidebar.** Keep the mood label at the top, with three compact meters for **Outlook**, **Energy**, and **Edge**. Keep **Draw**, the current starter, and **Stop cues** in reach. On a narrow screen, the collapsed strip shows the mood and expands to reveal the meters and controls. Use text labels as well as color so the values are readable at a glance.
- **Steve’s replies.** Show a small, optional reaction label such as **Amused**. Expand the reply to see the appraisal, recalled sources and why they surfaced, cues and their actual playback status, and any change in mood. Keep those details collapsed by default. Render saved replies that lack appraisal data without the new label. The stage reports playback before the cockpit calls a cue **Played**.
- **Reactions.** Browse the entire reaction family by face, gaze, and body. Pick an intensity, explicitly test a cue onstage, and inspect the playback log. Manual base poses live under **Settings → Stage & poses**.
- **Memory & Identity.** Filter by reaction and activity. Show why a memory surfaced and link to the exchange, card, or round it came from.
- **Starters** configures Ask a question and Defend a position. The active card and Draw live in Chat. Preserve activity, run, and card provenance across both formats.

## Rehearsal notes and turn feedback

Keep **Rehearsal notes** in a separate, collapsible area in Chat. The operator can jot down a freeform note during the exchange, then attach it to a Steve reply from that area or open the note directly from the reply. Show the selected turn and keep that selection fixed as new replies arrive. On narrow screens, the note area opens on demand and leaves the composer accessible. Keep a list of saved notes available for review after the exchange is cleared.

Free text comes first. These quick checks are optional and can be marked **Worked**, **Needs work**, or **Not observed**. Leave unchecked items unscored. Accept notes and partial feedback from the first rehearsal, including turns where some signals have yet to be implemented.

| Check | What the operator is judging |
| --- | --- |
| Appraisal | Did Steve read the situation correctly? |
| Recall | Did the memory he brought up improve the reply? |
| Expression | Did the face or body cue complement what he said? |
| Mood continuity | Did Outlook, Energy, and Edge carry forward plausibly across the exchange? |
| Repetition | Did a gesture or callback feel overused across recent turns? Mark **Needs work** if the repetition got in the way. |

Save feedback as operator-owned records in a dedicated store. Keep the note, any ratings, timestamp, and links to the assistant turn, activity context, and available turn or playback receipts. The saved note survives refresh, **Save for training**, **Bin exchange**, and Sleep. If the linked transcript is unavailable, the review view can still show the feedback with its saved context. Store references to the turn and receipts. Avoid copying the dialogue into feedback automatically. Keep the feedback outside the live prompt, memory recall and consolidation, training exports, and the stage overlay.

During rehearsal, compare the operator’s notes with what the turn trace reports. A cue can play successfully and still undercut the joke. Test saving a note during a streamed reply, attaching feedback to an earlier turn while new replies arrive, reviewing notes after binning the exchange, and confirming an incomplete scorecard survives intact.

## Turn trace and behavioral review

Assign one stable **turn execution ID** when a stimulus is accepted, including turns that later fail or are cancelled. The existing user and assistant message IDs link to it when those rows exist. Record each attempt and asynchronous event with its own ID, timestamp, and parent turn ID. A retry of the same turn gets a new attempt ID and shares the turn ID. A deliberate new prompt or repeated opener creates a new turn. Keep previous events when a retry succeeds, a cue finishes late, or feedback is added after the conversation. A Sleep batch can link to multiple source turns through its own batch ID.

| Part of the trace | What the operator can inspect |
| --- | --- |
| Stimulus | Chat or starter opener, activity, run, and card context. Follow the source link for dialogue when available. |
| Appraisal | Chosen reaction, its intensity, a short situation label, and whether appraisal fell back. |
| Recall | Memory IDs, contextual relevance, reaction boosts, and which candidates made it into the prompt. |
| Composition | Model, prompt version, Think setting, time to first text, time to commit, and token counts per model call. |
| Gate and commit | Proposed and applied changes, decision and reason, and links to the committed message and affect records. |
| Performance | Performance ID and selected cue intensity, what the stage reported as played, skipped, or interrupted, and time from commit to playback. |
| Human feedback | Operator ratings and notes from the separate feedback records. Keep missing ratings distinct from failed ratings. |

Keep **reaction**, **appraisal intensity**, **persistent affect**, **selected expression**, and **human feedback** independently measurable. Store appraisal intensity and cue intensity as different fields. Steve can appraise a moment as strongly annoying, apply a small Edge change, and communicate it with a restrained stare. Inspect the combination in context.

Extend the existing turn receipts and activity links. The current chat receipt already carries message IDs, model, prompt version, token usage, recall IDs, and gate result. Stage playback has independent performance IDs and a short in-memory history. Write durable cue outcomes with their turn link as they arrive, and give standalone manual rehearsals their own performance IDs. Keep trace payloads compact. Link to source records instead of copying conversation content into the new trace or feedback. The drilldown should respect the exchange disposition, with structured observations and operator notes available after an exchange is binned.

**First interface.** Add the per-reply drilldown and private feedback beside the existing Chat experience. Then add two quick Stream Deck ratings for appraisal fit. Use the explicitly selected reply when one is pinned, otherwise use the latest committed reply. Resolve and save the target turn at the press and show which turn received the rating. Later arrivals cannot move an existing rating.

**First tests.** Follow one real Terra turn from stimulus through stage receipt. Send another turn before rating the first one and verify the note and quick rating still link to the intended turn. Exercise a cancelled or retried attempt, a manual cue interruption, and a delayed or repeated playback receipt. Verify one committed affect change, accurate playback status, and separate feedback that survives Bin exchange. Keep model replay and stage-only rehearsal clearly labeled so they can be compared against ordinary live turns.

## Behavioral dashboard

Build the dashboard after the per-turn drilldown and operator feedback can reliably join on the execution ID. Give it a dedicated cockpit view so Chat can stay centered on the current exchange. Default to the current rehearsal or session and allow a date range. Filter by activity, model, prompt version, Think setting, and rehearsal run. Activity and run IDs let the operator compare an open conversation with a starter or debate while retaining one continuous conversational history.

| View | Contents and behavior |
| --- | --- |
| Session summary | Reaction-fit approval with rated and total turn counts, blocked proposals and invalid applied actions, average tokens per turn, and first-text latency. Show missing instrumentation and unrated turns explicitly. |
| Reaction heatmap | Eight reaction families by appraisal intensity from 1–5. Show the count inside each cell. Click a cell to filter the turn list to the corresponding reaction and intensity. Keep the counts equally accessible from the keyboard and in a narrow layout. |
| Turn list and detail | Show activity, stimulus reference, reaction, affect change, selected cue, actual playback, and feedback. The detail opens the same trace used from Chat and follows conversation references where the source is available. |
| Affect and repetition | Chart Outlook, Energy, and Edge over committed turns. Show expression choices and cue or callback repeats across nearby turns so the operator can tell when a pattern felt intentional. |
| Recall and performance | Show which recalled memories made it into replies and how the operator rated their usefulness. Compare selected cues with played, skipped, or interrupted cues. Keep manual rehearsals identifiable. |
| Timing and tokens | Compare time to first text, time to commit, and time from commit to first played cue. Break out token usage by appraisal and composition. |

Build the first dashboard from recorded turns and ratings. The approval rate uses turns explicitly rated for reaction fit as its denominator. Manual-only rehearsals and experimental replays are labeled and filterable. Add controlled replay later using saved cases and isolated state, with the model, prompt, recall strategy, and appraisal version attached to each run. Keep illustrative examples out of live aggregates.

**Dashboard checks.** Verify a heatmap cell’s count matches the drilldown, switching activity filters changes every aggregate consistently, delayed feedback joins the correct turn, and sparse data visibly shows its sample size. Test with an interrupted cue and an unrated turn so their status reaches the dashboard without being mistaken for completed playback or negative feedback.

## Phases and checkpoints

| Phase | Build | Proof in rehearsal and impact |
| --- | --- | --- |
| **1. Registry and ambient mood** | Define the shared reaction IDs and a dozen cues. Connect Outlook, Energy, and Edge to ambient movement. Add a family picker in the Reactions tab. | Audition the whole Happy group and see three distinct idle changes onstage. Affects the catalog, cockpit labels, and stage animation. Existing stored mood fields provide the starting values. |
| **2. Multi-cue stage playback** | Add a small scheduler for layered face, gaze, and body cues. Add **Stop cues** and playback receipts. Test with fixtures and manual controls. | Play a glance and hand beat together, then interrupt the next queued move. Check a clip transition and both voice states. Affects the stage and cockpit commands. The current single-pose path can serve as a fallback during rehearsal. |
| **3. Steve picks before he replies** | Add the appraisal step to the live turn. Pass the selected reaction to cue search, existing memory lookup, and the affect rules before composition. Add the expandable turn details. | Verify the chosen reaction was available to all three lookups before dialogue started. Compare time to first text and first audible word against the current system. Affects the live turn and adds a model step, so pause for a timing check before expanding adoption. |
| **4. Reaction-aware long-term recall** | Add a rebuildable vector index over approved facts and kept episodes. Start with contextual relevance and a bounded reaction bonus. Reconcile duplicates before admitting memories. Add Memory & Identity filters and recall reasons. | Check that an irrelevant same-reaction memory loses to a relevant memory with a different or missing tag. Check that repeat evidence links to one record, corrected facts keep their lineage, and superseded facts and binned exchanges stay out of results. Affects recall, admission, and indexing. The existing lookup is the fallback while the index builds or recovers. |
| **5. Refine the deck and cue library** | Try Conversation Starters with debate, open questions, and situations. Use rehearsal feedback to add or replace cues where a family lacks variety. | Run a round of each starter type, compare reaction choices, and verify that records still group by activity, run, and card. Affects the deck and catalog. Audience presentation gets its own pass after the performance feels right. |

The first two phases give you something visible to tune onstage before the live conversation has to wait for an appraisal. Review the result and the tradeoff at each checkpoint before moving on.

## Rehearsal build

Open **Reactions** and use **Open stage** if needed. Pick a family and cue, set its intensity, and test it onstage. Use **Add to sequence** to combine cues. Compatible cues can overlap. The scheduler spaces out conflicts on the same body part. **Stop playback**, **Stop cues**, or a manual pose cancels the sequence. The playback log reports completed, interrupted, and skipped cues for the current server session.

The stage now reads the existing affect values for ambient movement. **Settings → Diagnostics → Ambient mood** shows the values as Outlook, Energy, and Edge. The rehearsal controls run on a manual clock and work with stage voice off. Phase 3 adds automatic appraisal and attaches response cues to the start of the matching audio clip when voice is on.

The current **Chat** sidebar shows Steve’s mood, live Outlook, Energy, and Edge, and starter controls. On narrow screens the Steve button opens the meters and controls. The full reaction catalog lives in the **Reactions** tab.

An isolated GPT‑5.4 mini rehearsal on December 3, 2026 used three fictional turns. Agreement produced Happy with a satisfied nod and small smile. An absurd escalation produced Amused with a side-eye and held-back laugh. Contradictory rules produced Confused with a puzzled tilt and open palm. Chrome confirmed all six cues played and the sidebar showed the matching appraisals. The additional appraisal took 0.73–2.16 seconds in these three samples. The rehearsal replayed recorded model output into a separate instance. Automatic appraisal, emotion-aware recall, and audio-synced cues are later phases in the regular conversation.

### Live turn integration · December 4, 2026

- Chat keeps Outlook, Energy, and Edge in Steve’s sidebar. The stage uses these same numbers to shape ambient motion. Tap the reaction on a reply to inspect the turn and use **Rehearsal notes** to save a private note or any of the five ratings. A draft stays on its original turn while newer replies arrive.
- The **Behavior** view uses recorded turns. It shows the eight-family intensity heatmap, mood history, playback outcomes, recall feedback, repeated cue and memory references, validation decisions, timing, and tokens. Recent results are capped at 500 turns per date range.
- The live model appraises first. Relevance uses word overlap with a bounded reaction bonus for memories with matching source turns. The system merges exact normalized duplicate facts and their source references on admission. Semantic deduplication and consolidation tuning are deferred.
- In two isolated Terra turns, appraisal took 1.94–2.56 seconds and used 281–368 tokens. First dialogue arrived in 2.57–3.83 seconds. A simulated stage confirmed two Amused cues as played. A manual stop marked the next turn’s Nervous cue interrupted and its queued cue skipped. A pinned appraisal rating remained on the earlier turn after binning the exchange.
- Quick rating URLs are `/api/behavior/quick-feedback?rating=worked` and `/api/behavior/quick-feedback?rating=needs_work`. They use the pinned turn or the latest committed turn at press time. The cockpit confirms the turn number. Voice remains off and the stage overlay is out of this pass.

### Memory library and two-reaction recall

- The appraisal now asks for two distinct reaction families and two concrete search phrases. The primary still shapes mood and available expressions. The secondary reserves up to three of the ten recall slots. Relevance, source variety, and recent reuse affect which records fill the slots.
- Recall searches approved facts and operator-kept episodes with local MiniLM embeddings and SQLite. Dream content stays out of retrieval. Memories keep their source turns and activity lineage. Keyword recall remains available while the local index loads or if the extension is unavailable.
- Open a reply’s turn details to keep an episode. Memory & Identity lists facts and episodes by day, reaction, keyword, activity, or type. Chat → Memory tools houses Sleep and the context meter.
- The new store starts empty. Legacy facts and proposals are left out of the active library. Learned identity starts blank and the old pinned charter was cleared at the operator’s request.
