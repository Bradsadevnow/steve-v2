# Steve v2

Steve is an AI co-host: a catgirl VTuber with a 3D avatar, his own voice, a memory that grows, and dreams he performs on stage. Open the cockpit, draw a card, and argue with him about something ridiculous. He can also ask a real question, carry a conversation across activities, and bring back a callback when it fits.

## Run Steve

Use Node.js 24. Put your `STEVE_OPENAI_API_KEY` in a local `.env.local` file for OpenAI chat, Sleep, consolidation, dreams, and Dream Theater. **Settings → Chat & memory** shows the configured provider and the model from the latest reply.

~~~sh
npm ci
npm start
~~~

On Windows, `Start Steve.bat` starts the server and opens both views.

With an OpenAI API key, Steve can speak completed chat replies using OpenAI clip voice. Set `STEVE_VOICE_ENGINE=clip` to select it directly. Steve also uses it for chat when the local engine is unavailable.

For optional local streaming voice and Dream Theater narration on Vulkan, set `STEVE_VOICE_ENGINE=vox` and `STEVE_VOICE_BACKEND=vulkan` in `.env.local`, then restart Steve. VoxCPM2 needs a Vulkan-enabled audio.cpp server in `~/.unsloth/audio.cpp`, its model weights in the Hugging Face cache, and a reference recording you choose and have permission to use at `data/voices/steve_catgirl_ref.wav`. Omitting `STEVE_VOICE_BACKEND` selects CUDA.

| Open | What it’s for |
| --- | --- |
| [Cockpit](http://127.0.0.1:3737/controls) | Chat, starters, reaction rehearsal, memory, identity, dreams, turn review, and Steve's tools |
| [Stage](http://127.0.0.1:3737/stage) | The avatar view, a separate browser tab you stream or capture |

## Try it

1. In **Starters**, choose **Ask a question** or **Defend a position**.
2. Go to **Chat** and click **Draw**. Steve opens in character. Type a reply to keep talking or change the subject.
3. On the stage, click **Enable Steve audio** to hear him. His voice streams phrase by phrase while he writes, and his gestures land on the sentence he is saying.
4. Click the reaction on a reply to see what Steve picked up on, what he recalled, and which cues the stage played.
5. Open **Dreams**, pick a dream, and press **▶ Play on stage**. He tells it to chat while the stage becomes the dream behind him and the characters he brings up appear beside him.

## How it works

Each activity gives Steve something to do while the same conversation and identity carry forward. A turn appraises the moment, recalls useful memories, streams dialogue, and sends validated gestures to the stage. His voice is recorded locally with VoxCPM2 as he writes. His primary reaction guides his face, voice tone and mood.

Every 5 reviewed conversations Steve gets sleepy and chat waits until you **tuck him in**; then **consolidation** runs as a bedtime show on the cockpit and stage. It snapshots his memory first, finds memories about Steve himself, **sleeps on his memories** (GPT reads all of them at once and merges, rewords, rests and links them; the runtime checks the whole plan first and keeps receipts), writes one dream, and proposes identity notes for review. Every consolidation dream becomes a **Dream Theater** show. GPT writes four scenes with his lines, feelings and gestures, then the image model paints a wide shot and a close-up for each scene while Steve’s voice records the narration.

The cockpit and stage sparkle: mood-tinted glitter, a cursor trail, and bursts when things happen. Set the level, or turn it off, in Settings.

Steve can also use **tools**: web search with a free Wikimedia picture he gets to look at, and (at most once an hour) a rickroll. They go through one deny-by-default gate (a port of the Warden boundary) and are off unless `STEVE_TOOLS` is set. Each use shows up as a card under his reply; the freeze kill switch and budget live in **Settings**, and every attempt is receipted in **NerdStats**. See [the tools spec](notes/steve-tools.md).

## Project details

- [Detailed features and current status](FEATURES.md)
- [Documentation map](docs/README.md)
- [Project notes and handoffs](notes/README.md)
- [Guide for coding agents](AGENTS.md)

Runtime data, voice samples, dream pictures, feedback, and archives live locally under `data/`. When OpenAI handles a turn, its prompt includes recent context and selected memory text.

Run `npm test` to check the turn pipeline, memory, consolidation, voice, Dream Theater, stage controls, and the tool gate. Keep environment credentials and the `data/` directory out of Git.
