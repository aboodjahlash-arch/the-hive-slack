# The Hive

A Slack-native multi-agent swarm that builds software features end-to-end.

The swarm uses the OpenRouter API with the free `openrouter/free` model router by default. Set `OPENROUTER_API_KEY` and optionally `HIVE_LLM_MODEL` in your `.env` file.

## Quick start

```powershell
npm install
npm run build:mcp
# copy .env.sample -> .env and add Slack + OpenRouter credentials
npm start
```

## How to use

- **@mention** the bot in a channel: `@TheHive build an Express endpoint that returns ISO 8601 time`
- **Slash command**: `/hive-build` opens a modal to collect the request
- **App Home**: open the app’s home tab for live agent status and recent runs

## Docs

- [`docs/HANDOFF.md`](docs/HANDOFF.md) — architecture, directory tree, final manifest, env vars, deployment steps, and honest status report.
- [`docs/SCOPES.md`](docs/SCOPES.md) — OAuth scope reference with per-scope purpose.

## Verification

```powershell
npm run check    # type-check
npm run build:mcp
npm test         # 11 unit tests covering MCP tools, orchestrator, and Slack events
```
