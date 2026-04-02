# Woclaw

**Your personal AI agent stack** — a Bun + TypeScript runtime with a Gateway, WebSocket routing, ReAct-style agents, skills, and MCP tools. Inspired by [OpenClaw](https://github.com/openclaw/openclaw).

[简体中文](README.zh-CN.md)

### Standout: skills that grow with you

Drop folders under `~/.woclaw/workspace/skills/` or let the agent call **`save_workspace_skill`** to persist playbooks and lessons learned. New skills are picked up from the workspace (WebChat sidebar lists them) — no redeploy — so your **experience library** compounds over time, especially alongside optional **memory / context compression**.

---

## What works today

- **Gateway** — HTTP + WebSocket (`bun run src/index.ts gateway`), WebChat at `http://127.0.0.1:10045/` by default
- **Agent runtime** — OpenAI- or Anthropic-compatible APIs; tool loop with builtins + **MCP** (stdio / HTTP)
- **Channels** — WebChat; **Telegram** bot (opt-in via config)
- **Workspace & skills** — `AGENTS.md`, `SOUL.md`, `TOOLS.md`, and auto-scanned `skills/*/SKILL.md`; **`save_workspace_skill`** to write skills from chat so capabilities accumulate
- **CLI** — `gateway`, `agent`, `config`, `onboard`, `channel test`, gateway daemon helpers (`start` / `stop` / …)
- **Config** — Typed JSON at `~/.woclaw/woclaw.json`, plus **[JSON Schema](woclaw.schema.json)** and **[template](woclaw.config.template.json)**
- **Memory / context** — Optional embedding + tiered memory budgets (`contextCompression`, `memory`)

## Screenshots

**Main flow** — WebChat: tools, reasoning, and dispatch in one thread.

![Main flow — WebChat](images/main.png)

**Sub-agent run** — Browser (or other) sub-agent steps, commands, and inline capture.

![Sub-agent execution](images/subagent.png)

**Execution result** — Structured output and rich cards from tool runs.

![Execution result](images/result.png)

## What might come next

More channel adapters, stronger multi-agent orchestration, richer control-plane UX, and polish for self-hosted / production setups — follow the repo and [`openspec/`](openspec/) for evolving contracts.

## Install & run

```bash
git clone https://github.com/429365799/woclaw.git && cd woclaw
bun install
bun run src/index.ts onboard
```

Set an API key (match your provider in config):

```bash
export OPENAI_API_KEY="sk-..."
# or: export ANTHROPIC_API_KEY="sk-ant-..."
```

Optional model override:

```bash
bun run src/index.ts config set agent.model "gpt-4o"
```

Start:

```bash
bun run src/index.ts gateway
# or: bun run dev
# custom port: bun run src/index.ts gateway --port 3000
```

Global CLI after `bun link` or `npm link`: `woclaw gateway`, `woclaw config …`, etc.

## Configuration (cheat sheet)

| Area | What it does |
|------|----------------|
| `agent.model` | Default chat model id |
| `agents` | Per-role models / `provider` id (e.g. `master`, `default`) |
| `providers[]` | `baseUrl`, `apiKey` (`env:VAR` or literal), `style`: `openai` \| `anthropic` |
| `gateway` | `port`, `bind`: `loopback` \| `all`, `verbose` |
| `channels.webchat` | `enabled` |
| `channels.telegram` | `enabled`, `botToken`, `allowedUserIds`, `allowedChatIds`, TLS skip option |
| `mcpServers` | Named servers: `stdio` (`command`, `args`, `env`) or `http` (`url`) |
| `contextCompression` | `embedding` (provider ref + model + dimensions), `memory` tiers |
| `memory` | Top-level memory defaults (if not only under `contextCompression`) |
| `embedding` | Optional top-level embedding ref (overrides compression block when set) |
| `network.proxy` | Optional HTTP(S) proxy URL |
| `workspace.path` | Override default workspace directory |

**Files & dirs:** config `~/.woclaw/woclaw.json`; runtime temp dir **`~/.woclaw/temp/`** (created on gateway start) — use it for screenshots and tool scratch, not random paths under skills.

**Env vars (typical):** `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `TELEGRAM_BOT_TOKEN` when referenced as `env:…` in config.

## Scripts

| Script | Command |
|--------|---------|
| Dev gateway | `bun run dev` |
| Typecheck | `bun run typecheck` |
| Tests | `bun test` |

## License

MIT
