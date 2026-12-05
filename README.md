# Steve v2

Steve is an AI co-host: a catgirl VTuber with a 3D avatar, his own voice, a memory that grows, and dreams he performs on stage. Open the cockpit, draw a card, and argue with him about something ridiculous. He can also ask a real question, carry a conversation across activities, and bring back a callback when it fits.

## Run Steve

Use Node.js 24. To use OpenAI for chat, put your `STEVE_OPENAI_API_KEY` in a local `.env.local` file. For local chat, leave that key unset and configure an OpenAI-compatible Unsloth endpoint under **Settings → Chat & model**. Consolidation, dreams and Dream Theater need the OpenAI key.

~~~sh
npm ci
npm start
~~~

On Windows, `Start Steve.bat` starts the server and opens both views.

| Open | What it’s for |
| --- | --- |
| [Cockpit](http://127.0.0.1:3737/controls) | Chat, starters, reaction rehearsal, memory, identity, dreams, and turn review |
| [Stage](http://127.0.0.1:3737/stage) | The avatar view, a separate browser tab you stream or capture |

## Try it

1. In **Starters**, choose **Ask a question** or **Defend a position**.
2. Go to **Chat** and click **Draw**. Steve opens in character. Type a reply to keep talking or change the subject.
3. On the stage, click **Enable Steve audio** to hear him. His voice streams phrase by phrase while he writes, and his gestures land on the sentence he is saying.
4. Click the reaction on a reply to see what Steve picked up on, what he recalled, and which cues the stage played.
5. Open **Dreams**, pick a dream, and press **▶ Play on stage**. He tells it to chat while its four pictures play in the bottom third.

## How it works

Each activity gives Steve something to do while the same conversation and identity carry forward. A turn appraises the moment, recalls useful memories, streams dialogue, and sends validated gestures to the stage. His voice is recorded locally with VoxCPM2 as he writes. His primary reaction guides his face, voice tone and mood.

Every 5 reviewed conversations, **consolidation** runs. It snapshots his memory first, finds memories about Steve himself, links related memories, writes one dream, and proposes identity notes for review. Every consolidation dream becomes a **Dream Theater** show: GPT writes four scenes with his lines, feelings and gestures, an image model paints four chibi pictures, and his voice records them, all in under two minutes.

The cockpit and stage sparkle: mood-tinted glitter, a cursor trail, and bursts when things happen. Set the level, or turn it off, in Settings.

## Project details

- [Detailed features and current status](FEATURES.md)
- [Project notes and handoffs](notes/README.md)
- [Guide for coding agents](AGENTS.md)

Runtime data, voice samples, dream pictures, feedback, and archives live locally under `data/`. When OpenAI handles a turn, its prompt includes recent context and selected memory text.

Run `npm test` to check the turn pipeline, memory, consolidation, voice, Dream Theater, and stage controls. Keep environment credentials and the `data/` directory out of Git.
