# Steve v2 README outline

Draft structure for the [repository README](../README.md). The [feature inventory](../FEATURES.md) has the details behind each section.

## 1. What Steve is

Open with the premise in plain English.

> Steve is an AI co-host with a 3D avatar. Open the cockpit, draw a card, and argue with him about something ridiculous. He can also ask a real question, carry a conversation across activities, and pull up a callback when it fits.

Mention that Steve runs from a local app and uses a configured model for dialogue. A still or short clip of the stage can go here when one is ready for the README.

## 2. What you can do

- **Chat with Steve.** Stream a reply, turn on Thinking when you want to give him more time, and see his current mood.
- **Start a round with no prep.** Draw a question Steve asks in character or give him a position to defend. Return to open conversation with the same history and identity.
- **Put him onstage.** Use the separate VRM stage, audition expressions, or show what his mood does to the idle animation.
- **Follow the turn.** See what Steve reacted to, what he remembered, and what the stage actually played.

Link to the [detailed feature list](../FEATURES.md) after this section.

## 3. Run it

Use the Node.js 24 setup tested in this repo.

~~~sh
npm ci
npm start
~~~

| Open | Use it for |
| --- | --- |
| [Cockpit](http://127.0.0.1:3737/controls) | Chat, starters, rehearsal, memory, and settings |
| [Stage](http://127.0.0.1:3737/stage) | The avatar view to capture for a show or demo |

Put `STEVE_OPENAI_API_KEY` in a local `.env.local` for the configured OpenAI chat model. To use local chat, leave that key unset and configure your Unsloth endpoint in **Settings → Chat & model**. Sleep also uses the Unsloth endpoint. Keep the key and runtime data out of Git.

## 4. Try a round

1. Choose **Ask a question** or **Defend a position** in **Starters**.
2. Go back to **Chat** and click **Draw**. Steve opens. Reply in the same chat.
3. Open the stage and press **M** to demo what Valence, Arousal, and Irritation do to his neutral idle. Close the popup to resume the live stage.
4. Click the reaction on Steve’s reply to inspect the turn. Save rehearsal feedback or keep a moment as an episode.

## 5. How a turn works

Use one short diagram and a few sentences.

~~~text
Message or drawn card → appraisal → memory recall → streamed draft → validation
                                                                         ├─→ stage
                                                                         └─→ turn record
~~~

Explain that Steve keeps his identity across activities. The primary reaction guides his physical cues and mood. A second reaction broadens memory recall. The stage reports back so the cockpit can show what played.

## 6. What gets saved

Cover the editable conversation budget, approved facts, saved episodes, pinned identity notes, learned notes, and the archive created by **Save for training**. Explain that embeddings, feedback, and archives are stored locally. With OpenAI chat selected, recent dialogue and relevant memory excerpts can be sent to OpenAI as prompt context.

## 7. What’s ready to use

Text chat, card activities, the 3D stage, reaction rehearsal, memory, and Behavior are available. Stage voice is paused. Stream Deck actions use local shortcuts or endpoints and require button mapping. The [feature inventory](../FEATURES.md#what-is-deferred) gives the boundary for each.

## 8. Development and credits

Point developers to `npm test` and [the project notes](README.md). Add credit and license information for the starter sources, avatar, and animation assets once verified.

