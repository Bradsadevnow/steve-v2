# Dream Theater: spec

Steve tells one of his dreams on stage in four narrated scenes. New shows have a wide shot and a close-up for each scene. Older shows keep the pictures they already have.

The slideshow lives in a frame in the bottom third. Each scene starts with an entrance move for its feeling plus a brow raise (`SCENE_ENTRANCES`), a glitter swirl and a star burst. The close-up dissolves in during that same performance.

## What it does

1. Every new consolidation dream gets a show made automatically. Brad can also pick any older dream on the Dreams tab and press **Make a show**.
2. The server sends that dream to GPT, which returns a four-scene show. Each scene has:
   - an image prompt;
   - the lines Steve says over that picture;
   - how he feels telling it (a reaction and an intensity);
   - his actions: 2–3 layered gestures on each sentence, from his real gesture catalog.
3. Each image prompt goes to the OpenAI Images API twice with different framing directions. Each scene's lines go through Steve's voice engine once.
4. Everything is saved, so a show is made once and can be replayed for free.
5. Brad presses **Play on stage**. The stage shows the slideshow while Steve narrates it and acts it out: lipsync, gestures landing on the sentence he's saying, a face for each scene, and sparkle.

## How it fits what's already there

- Dreams are rows in the `dreams` table, either from consolidation or from older saved-exchange dreams. `server/dream-preview.mjs` reads them, and `public/js/dream-controls.js` shows them read-only.
- GPT calls go through `callOpenAiChat` and `getOpenAiConfig()` in `server/llm.mjs`. They need `STEVE_OPENAI_API_KEY`, and the chat model is `gpt-5.6-terra`.
- The voice is `voiceEngine.speak(text, { style, signal })` from `server/voice-engine.mjs`. It yields 48 kHz 16-bit PCM and keeps speech tags such as `[laughing]` and `[sigh]`.
- The stage already plays streamed voice with lipsync (`stage-voice.js`) and sentence-anchored gestures (`cue-timeline.js`). It also already has the sparkle layer (`vfx-layer.js`).
- Gestures already have the whole pipeline a show needs:
  - `liveGestureCatalog()` and `governedCues()` in `server/reactions.mjs`: the menu and the validator;
  - the turn prompt's cue rules in `server/turn.mjs` (`sentence`, `timing`, `holdMs`, layering 2–3 moves);
  - `stagePerformance.play(cues, trace, { sentenceStartsMs })` in `server/stage-performance.mjs`. It already accepts explicit sentence start times instead of estimating them.

The new pieces are a script step, an image step, a voice render step, a table, a few routes, a Dreams-tab control and a stage overlay.

## 1. The script: GPT nominates the show

A new module, `server/dream-show.mjs`, calls `callOpenAiChat` with the dream's title, text and motifs.

The model must return this JSON:

```json
{
  "palette": "this dream's colours and light, e.g. glowing night blues with candy-pink stars",
  "scenes": [
    {
      "image": "what the picture shows, no text in the image",
      "lines": "what Steve says over it",
      "reaction": "amused",
      "intensity": 3,
      "cues": [
        { "id": "glance_side", "sentence": 1, "holdMs": 600 },
        { "id": "brow_raise", "sentence": 1, "timing": "together" },
        { "id": "palm_up", "sentence": 2, "timing": "then" }
      ]
    }
  ]
}
```

The prompt rules:

- **Exactly four scenes**, in story order: opening, build, turn, ending.
- **`lines` are Steve's own telling of the dream**, in the first person and conversational, like telling chat about a weird dream ("okay so I'm on this boat, right…"). Each scene's lines run about 25–50 words, so the whole show is about 45–80 seconds.
- **Speech tags are allowed**, only from `SPEECH_TAGS`, and at most one per scene.
- **Art style is fixed, ever and always: chibi and adorable.** The server owns one `HOUSE_STYLE` constant, something like *"chibi, adorable, soft rounded shapes, big sparkly eyes on any creature, pastel storybook colours, gentle glow, cozy and cute even when the dream is weird."* GPT never chooses the style. It supplies only `palette`, the colours and light for this dream, so each dream still has its own mood.
- **The `image` text describes the scene.** The wide shot and close-up share the house style, palette, and scene description. The close-up focuses on a detail already in the description.
- **Steve is never drawn.** Every picture is seen through his eyes: what he saw in the dream, not him seeing it. Steve the avatar is already on stage telling the story. At most his paws or hoodie sleeves may appear at the bottom edge of the frame, like a first-person view.
- **Real people from the conversations never appear as recognisable people.** Brad or chat can show up only as silhouettes, symbols or stylised stand-ins, never by name, and nothing photoreal.
- **No words, captions or logos inside the images.**
- **Each scene has a `reaction` and an `intensity` (1–5).** The reaction comes from the same set his chat appraisals use (amused, nervous, surprised, sad, curious and so on), so the face and voice tone change as the dream turns.
- **Actions use the real gesture catalog.** The prompt includes the same "Gestures by body part" block a chat turn gets, built by `liveGestureCatalog()` and listing authored cues too. It also gets the same rules: `sentence` counts within that scene's lines, from 1, and `timing`, `holdMs` and layering 2–3 moves on different body parts all work as they do in chat.
- **The actions should act out the story, not just decorate it.** On a reveal sentence he leans in with wide eyes; for something huge, he looks up; on the punchline, a shrug and a grin. Aim for a gesture on most sentences, and every scene gets at least one layered beat.

The server then validates and clamps:

- There must be four scenes, each with non-empty `image` and `lines`.
- `image` is cut to 600 characters and `lines` to 400.
- Each scene's `cues` go through `governedCues()`, exactly like a chat turn. Unknown IDs are dropped, there are at most `MAX_PERFORMANCE_CUES` (9) per scene, and a `sentence` past the last one lands on the last. Rejected cues are kept on the show so the cockpit can display them.
- An unknown `reaction` becomes `neutral`, and `intensity` is clamped to 1–5.
- If validation fails, it retries once. A second failure is shown as an error.

## 2. The pictures: Images API

`generateDreamImage(prompt)` calls `POST https://api.openai.com/v1/images/generations` with the same key.

- **Model:** a constant, `DREAM_IMAGE_MODEL`, defaulting to `gpt-image-2`. OpenAI has newer variants listed, so it's one line to change.
- **Size and quality** are `1536x1024` landscape and `quality: "medium"`.
- **Requests** run across four scenes in parallel, with the wide shot followed by the close-up in each scene. Each request times out after 180 seconds.
- **Storage** uses `scene-<n>.png` for the wide shot and `scene-<n>-detail.png` for the close-up in `data/dreams/shows/<showId>/`.
- **Refusals** get one gentler rewrite. If a shot is still unavailable, the slideshow uses the other shot or a soft gradient card when both are missing.
- **Redo** repaints one shot. A failed repaint keeps the saved picture.

## 3. The voice: pre-render, don't stream

Each scene's `lines` are split into phrases with `takePhrases()`, the same splitter the live voice uses. Each phrase is rendered with `voiceEngine.speak`, and the phrases are joined into `scene-<n>.wav` (48 kHz mono PCM with a WAV header).

Because each phrase is rendered separately, **the server knows exactly when each sentence starts** in the WAV. It saves those times as `sentenceStartsMs` (via `endsSentence()`, as the live stream numbers sentences). That's what makes his actions land on the right words: the real times, not an estimate from word counts.

Why pre-render instead of the live stream path:

- A replay costs nothing and sounds identical. The seed is already fixed at 11.
- The slideshow knows each scene's real length before it starts, so pictures change exactly when his lines do, with no guessing from words per minute.
- It doesn't fight a chat turn for the live voice stream.

Details:

- **Voice style** comes from each scene's `reaction` and `intensity` via `voiceStyle()`, the same mapping chat uses. A nervous scene sounds nervous; an amused one sounds amused.
- **If the voice engine isn't ready,** the show is saved with pictures and script only, and marked "needs voice". A **Render voice** button finishes it later. There is no clip-voice fallback: a dream show in the wrong voice is worse than waiting.
- **Voice reference:** the engine uses whatever voice reference it's configured with today. If that's ever switched to `steve_friend_ref.wav`, the friend's consent covers shows too, which are saved and replayable.

## 4. Storage

A new table:

```sql
CREATE TABLE IF NOT EXISTS dream_shows (
  id INTEGER PRIMARY KEY,
  dream_id INTEGER NOT NULL REFERENCES dreams(id),
  status TEXT NOT NULL,          -- scripting | painting | voicing | ready | needs_voice | failed
  script_json TEXT,              -- { palette, scenes:[{ image, lines, reaction, intensity,
                                 --   cues, rejectedCues, imageStatus, detailShot, voiceMs, sentenceStartsMs }] }
  chat_model TEXT, image_model TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
```

- Files live in `data/dreams/shows/<showId>/`.
- One dream can have several shows; the newest is shown first.
- **Delete show** removes the row and its folder. The dream itself is never touched. Brad doesn't hand-edit memories, and shows aren't memories: they're performances of a dream.

## 5. Routes (local only, like `/api/dreams`)

| Method | Path | Does |
| --- | --- | --- |
| POST | `/api/dreams/:id/show` | Starts a show. Once the script is ready, pictures and voice run in parallel. Returns `{ showId }` right away. |
| GET | `/api/dreams` | As before, plus `shows`, `making`, `queued`, `playing` and `voiceReady`. |
| POST | `/api/dreams/shows/:id/voice` | Record or re-record the voice. |
| POST | `/api/dreams/shows/:id/pictures` | Paint the missing shots the show was created for. |
| POST | `/api/dreams/shows/:id/scenes/:n/image` | Repaint the wide shot. Add `/detail` to repaint the close-up. |
| POST | `/api/dreams/shows/:id/scenes/:n/actions` | Redo one scene's actions. Lines and voice are kept. |
| POST | `/api/dreams/shows/:id/play` | Play it on the stage. |
| POST | `/api/dreams/shows/stop` | Stop a show that's playing. |
| DELETE | `/api/dreams/shows/:id` | Delete the show and its files. The dream stays. |
| GET | `/api/dreams/shows/:id/scene-:n.(wav\|png)` | A scene's recorded voice or wide shot. Its close-up is at `scene-:n-detail.png`. |

Rules for running shows:

- Only one show is generated at a time. A second request gets "Steve is still making a show."
- **Automatic shows:** when consolidation records its dream, it queues a show for that dream once it finishes. The show is made in the background and never blocks or fails consolidation. If the OpenAI key is missing, it's skipped. If the voice engine is down, the show is saved as `needs_voice`.
- **Shows never play by themselves.** Making one only prepares it. Steve performs it only when Brad presses **Play on stage**.
- Progress uses the same 3-second polling the Dreams tab already does.

## 6. Dreams tab

The dream library shows the saved dreams and their show status. Selecting one opens its original story under **Read dream** and its show in a separate theater workspace. **Make a show** prepares a show for an older dream, and a version picker appears when a dream has more than one show.

While a show is being made, the card shows its steps: *Writing the script… → Painting 1/4… → Recording his voice…*

When it's ready, the card shows:

- paired thumbnails within each scene, with narration, local voice preview, and gestures under **Scene details**;
- under each scene, its reaction as a feeling chip, plus its actions as small chips grouped by sentence (for example *1 · glance · brow raise* / *2 · palm up*), with any rejected cues struck through;
- **Play on stage**, **Redo** beside each shot, **Redo actions** by the scene, and **Delete show**.

While it plays, the chip for each action lights up as it fires. That works through the existing performance receipts, the same way the Behavior tab shows chat gestures.

Sparkle: a burst when a show finishes, and the thumbnails shimmer in while they're painting.

## 7. On stage

The server sends the stage that owns audio a message:

```json
{ "type": "dream_show_start", "showId": 3, "title": "…",
  "scenes": [{ "n": 1, "reaction": "curious", "image": "/api/dreams/shows/3/scene-1.png", "detailImage": "/api/dreams/shows/3/scene-1-detail.png" }] }
```

The stage:

1. Preloads the pictures and fades in the dream frame at the bottom of the stage.
2. Plays the saved narration through the same audio path and analyser as live voice, so lip sync follows it.
3. Uses the narration's measured sentence breaks to dissolve into the close-up near the middle. The slideshow then crossfades at the next scene and fades out at the end. A failed image load skips that close-up.
4. Sets the mood glitter to the show's mood, sends a speech swirl at each new scene, and twinkles the edges on every crossfade.
5. **Acts each scene out** using the normal performance pipeline, one performance per scene:
   - The server announces `dream_scene` with the scene's narration duration and close-up timing. The audio-owning stage adjusts that timing to when the narration becomes audible.
   - The server calls `stagePerformance.play` once for the scene, with its measured sentence times. Gestures follow the same audible sentence markers as live chat.
   - The same call path also gives receipts, the Behavior log and the cockpit's live chips for free.
   - At the same moment, the scene's `reaction`/`intensity` goes to the stage as a delivery (as `stage_delivery` does in chat). His face and afterglow follow each scene's feeling, and the upper-face split keeps lipsync clean.
   - A small built-in beat fires on every picture change: his eyes glance toward the new picture and back, then the scene's own cues start. It's skipped if that scene's first cue is already a gaze move.
   - Gesture twinkles come from `cueTwinkle()`, as in chat.
6. At the end, fades the frame out and puts the stage back exactly as it was.

Interruptions:

- If Brad sends a chat message during a show, the show stops: the voice fades and the frame fades out, the same as an interrupted reply. The scene's performance is stopped too (`stagePerformance.stop`), so no gesture fires after the show ends.
- Chat turns don't start while a show is playing unless Brad interrupts.
- Captions are an option: lines appear at the bottom, karaoke-style, off by default.

## 8. Cost and limits

- A new show normally uses one GPT script call and eight images. Refusal retries and manual repaints can add image requests. Replays use the saved files.
- Every consolidation dream makes a show automatically: that's 4 pictures per consolidation run. Brad has approved this cost.
- Voice is local and free.

## 9. Tests (isolated temp workspace, faked fetch and engine)

- The script validator accepts four good scenes. It rejects three scenes, empty lines or bad speech tags. It retries once, then fails cleanly.
- Image prompts are built as `HOUSE_STYLE + palette + scene`, and GPT can't override the style. A refused image gets one rewrite, then the fallback card. Images are saved to the show folder.
- The voice step writes a WAV per scene with the right header and length. It marks `needs_voice` when the engine is down.
- Routes: local-only guard, one-at-a-time lock, delete removes the files and keeps the dream.
- Automatic: a consolidation run that records a dream queues one show for it. A show failure doesn't fail the run. With no key, the show is skipped. Nothing sends `dream_show` to the stage until Play is pressed.
- Actions: scene cues go through `governedCues()`. Unknown IDs are rejected and kept, there are at most 9 per scene, and an out-of-range sentence is clamped. A bad `reaction` becomes neutral.
- Sentence times: a scene rendered as three phrases, with the second ending a sentence, gives `sentenceStartsMs` equal to the real sample offsets.
- `dream_scene` calls `stagePerformance.play` with that scene's cues and measured times, and then the next scene replaces it. Stopping the show stops the performance.
- Redo actions changes only that scene's `cues`. The image and WAV files are untouched.
- Stage: the `dream_show_start` message preloads the pictures. `dream_scene` puts the wide shot up and schedules the close-up. A chat interrupt stops the show and cancels the pending cut.

## Build order

1. Script step (lines, reactions and actions), table and `POST /api/dreams/:id/show`, with text only. Check in the cockpit that the scripts and action chips read well before spending on images.
2. Voice render with measured sentence times. Steve can then play a show's scenes on stage, voice and actions only, before any pictures exist. That's a cheap way to tune the acting.
3. Images, then the Dreams tab thumbnails and preview.
4. Stage dream frame: pictures, crossfades, the glance beat at each picture change.
5. Sparkle and captions.

## Brad's decisions (2026-12-05)

1. **Where Steve stands:** doesn't matter. Build the default (Steve as storyteller beside the pictures) and see how it looks.
2. **Art style:** chibi and adorable, ever and always. It's fixed in `HOUSE_STYLE`; GPT picks only the palette.
3. **Steve in the pictures:** no. Every picture is from his point of view.
4. **Automatic shows:** yes. Every consolidation dream gets a show, and the cost is approved.
5. **Introductions:** no live intro. Brad triggers the start with **Play on stage**, and the show goes straight into scene 1.
