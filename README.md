# Steve v2

Steve is an AI co-host with a 3D avatar. Open the cockpit, draw a card, and argue with him about something ridiculous. He can also ask a real question, carry a conversation across activities, and bring back a callback when it fits.

## Run Steve

Use Node.js 24. To use OpenAI for chat, put your `STEVE_OPENAI_API_KEY` in a local `.env.local` file. For local chat, leave that key unset and configure an OpenAI-compatible Unsloth endpoint under **Settings → Chat & model**. Sleep consolidation uses the same model as chat: GPT when the key is set, Unsloth otherwise.

~~~sh
npm ci
npm start
~~~

| Open | What it’s for |
| --- | --- |
| [Cockpit](http://127.0.0.1:3737/controls) | Chat, card setup, reaction rehearsal, memory, and turn review |
| [Stage](http://127.0.0.1:3737/stage) | The avatar view to capture for a show or demo |

## Try a starter

1. In **Starters**, choose **Ask a question** or **Defend a position**.
2. Go to **Chat** and click **Draw**. Steve opens in character. Type a reply to keep talking or change the subject.
3. On the stage, press **M** to try the Mood Demo and see how Valence, Arousal, and Irritation change Steve’s idle. Press **Esc** to return to live mood.
4. Click the reaction on a reply to see what Steve picked up on, what he recalled, and which cues the stage played. You can keep an episode or leave rehearsal feedback from there.

## How it works

Each activity gives Steve something to do while the same conversation and identity carry forward. A turn can appraise the situation, recall useful memories, stream dialogue, and send validated cues to the stage. Steve’s primary reaction guides expression and mood. A second reaction gives recall another angle. Playback reports and feedback stay linked to the turn.

The conversation window defaults to 10,000 estimated tokens. Approve facts, keep episodes, and read pinned or learned notes under **Memory & Identity**. **Save for training** keeps a local exchange for later review.

Stage voice is paused. The browser microphone can dictate chat on supported browsers. Stream Deck actions are available for local button mapping.

## Project details

- [Detailed features and current status](FEATURES.md)
- [Project notes](notes/README.md)

Runtime data, feedback, and archives live locally. Embeddings run locally when the optional model is installed. When OpenAI handles a turn, its prompt includes recent context and selected memory text.

Run `npm test` to check the turn pipeline, memory, feedback, and stage controls. Keep environment credentials and the `data/` directory out of Git.

