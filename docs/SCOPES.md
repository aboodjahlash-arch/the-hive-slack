# The Hive — OAuth Scopes Reference

These scopes are declared in `manifest.json` and were verified against the current Slack API documentation.

## Bot token scopes

| Scope | Why The Hive needs it |
|-------|------------------------|
| `app_mentions:read` | Receive `@TheHive` mention events that kick off a swarm run. |
| `assistant:write` | Use Slack Agent features such as thread status indicators and the Agent panel. |
| `channels:history` | Read public channel history when grounding a build request in recent Slack context. |
| `chat:write` | Post swarm status updates, Block Kit summaries, and error messages. |
| `commands` | Support the `/hive-build` slash command and its modal. |
| `groups:history` | Read private channel history for the same context-gathering purpose. |
| `im:history` | Read DM history so users can interact with the swarm in direct messages. |
| `users:read` | Resolve user IDs to names for the App Home dashboard. |
| `search:read.public` | Search public channels via the Real-time Search API (`assistant.search.context`). |
| `search:read.files` | Include files in Real-time Search results. |
| `search:read.users` | Include users in Real-time Search results. |
| `canvases:write` | Create a Slack Canvas summary at the end of a successful run. |
| `pins:write` | Pin a fallback summary message if Canvas creation is not available. |

## Notes

- There is **no dedicated Slack “summarization” API**. The project uses an LLM-generated summary of the swarm’s own logs. This matches the verified Slack documentation.
- `assistant.search.context` is the current, documented Real-time Search API endpoint. The legacy `search.messages` endpoint is deprecated, so it is not used.
- Canvas creation is verified and available via `canvases.create` with the bot-scope `canvases:write`. On free teams the `channel_id` parameter is required.
