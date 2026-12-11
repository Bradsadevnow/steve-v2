# Security boundaries

Steve binds to `127.0.0.1:3737` by default. The server accepts `HOST` and `PORT` overrides and applies local-request and origin checks on sensitive routes such as snapshots and Dreams. Chat (`/api/chat`, `/api/chat/clear`) and the `/ws` socket, whose `init` carries the conversation, memories and identity, also require a local name in `Host` (`127.0.0.1`, `localhost`, `[::1]`) so a DNS-rebound website is refused (`isOwnPageRequest`). Review those checks before changing how the app is exposed. [Server routes](../server/index.mjs)

| Asset or boundary | Current handling |
| --- | --- |
| API credentials | The OpenAI key comes from the environment. Local provider settings can persist in `data/llm_config.json`. Keep `.env.local`, `data/`, and credentials out of Git, logs, and fixtures. |
| SQLite, receipts, snapshots, and show files | Stored under `data/`. Read Steve's real database only in read-only mode and keep tests in temporary workspaces. Agent permission for mutating actions is in [AGENTS.md](../AGENTS.md#house-rules). |
| Voice reference recordings | Steve's reference is `data/voices/steve_catgirl_ref.wav`. Get consent from the speaker before using the friend reference. |
| OpenAI | Chat can send conversation context and selected memory text. Clip speech sends dialogue. Dream Theater image generation sends the assembled picture prompt. [Provider](../server/llm.mjs) · [Clip speech](../server/speech.mjs) · [Dream Theater](../server/dream-show.mjs) |
| Optional web tools | Disabled by default. The gate authorizes operations. The coordinator tracks private and public reads in a turn. Treat results as untrusted input. [Tool runtime](../server/tools/runtime.mjs) · [Coordinator](../server/tools/coordinator.mjs) |
