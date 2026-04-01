# 🦞 Woclaw — Personal AI Agent OS

A personal AI assistant platform inspired by [OpenClaw](https://github.com/openclaw/openclaw). Gateway + Agent Runtime + Skills, built with Bun + TypeScript.

## Quick Start

```bash
# Install dependencies
bun install

# Run onboarding
bun run src/index.ts onboard

# Set your API key
export OPENAI_API_KEY="sk-..."
# or: export ANTHROPIC_API_KEY="sk-ant-..."

# Choose a model (optional, defaults to gpt-4o)
bun run src/index.ts config set agent.model "gpt-4o"

# Start the Gateway
bun run src/index.ts gateway
```

Open http://127.0.0.1:10045/ to use WebChat.

## CLI Commands

| Command | Description |
|---------|-------------|
| `woclaw gateway` | Start the Gateway (HTTP + WebSocket) |
| `woclaw gateway --port 3000` | Start on a custom port |
| `woclaw gateway --verbose` | Enable verbose logging |
| `woclaw agent -m "hello"` | Send a message to the Agent |
| `woclaw config set <key> <value>` | Set a config value |
| `woclaw config get <key>` | Get a config value |
| `woclaw config list` | List all config |
| `woclaw onboard` | Set up workspace and config |

## Configuration

Config file: `~/.woclaw/woclaw.json`

Gateway 启动时会确保存在 **`~/.woclaw/temp/`**，作为临时文件（截图、工具中间产物等）的统一目录；勿往 `workspace/skills` 等路径随意落盘临时文件。代码侧可使用 `getWoclawTempDir()`（见 `src/config/loader.ts`）。

仓库根目录提供完整 **[JSON Schema](woclaw.schema.json)** 与 **[配置模板](woclaw.config.template.json)**（可复制到上述路径；若需编辑器校验，可把 `woclaw.schema.json` 一并放到 `~/.woclaw/` 并把模板里的 `$schema` 改为 `"woclaw.schema.json"`）。

```json
{
  "agent": {
    "model": "gpt-4o"
  },
  "providers": [
    {
      "id": "openai",
      "baseUrl": "https://api.openai.com",
      "apiKey": "env:OPENAI_API_KEY",
      "style": "openai"
    }
  ],
  "gateway": {
    "port": 10045,
    "bind": "loopback",
    "verbose": false
  },
  "mcpServers": {}
}
```

**MCP (`mcpServers`):** 可选。键名为逻辑名；每个值为 `transport: "stdio"` 或 `transport: "http"` 之一（与 [woclaw.schema.json](woclaw.schema.json) / 运行时 Zod 一致）。`gateway` 启动时会尝试连接；失败仅告警，不阻止网关启动。模板 [woclaw.config.template.json](woclaw.config.template.json) 中含 `"mcpServers": {}`，可按需增删条目。

Stdio 示例（子进程 + MCP SDK）：

```json
"mcpServers": {
  "filesystem": {
    "transport": "stdio",
    "command": "npx",
    "args": ["-y", "@modelcontextprotocol/server-filesystem", "/absolute/path/to/allowed/root"],
    "env": { "FOO": "bar" }
  }
}
```

HTTP(S) 示例（Streamable HTTP，必要时客户端会回退 SSE）：

```json
"mcpServers": {
  "remote": {
    "transport": "http",
    "url": "http://127.0.0.1:3333/mcp"
  }
}
```

**Providers:** The first entry in `providers` is used. You can point to local or third-party APIs:

- **style `openai`** — OpenAI-compatible API (`POST /v1/chat/completions`, SSE stream).
- **style `anthropic`** — Anthropic-compatible API (`POST /v1/messages`, SSE stream).

**apiKey:** Use `"env:VAR_NAME"` to read the key from `process.env.VAR_NAME`, or put the key string directly (not recommended for shared configs).

Example — local LM Studio (uses `/v1/messages`, so use `anthropic` style):

```json
"providers": [
  {
    "baseUrl": "http://127.0.0.1:1234",
    "apiKey": "sk-local",
    "style": "anthropic"
  }
]
```

Example — local OpenAI-style API:

```json
"providers": [
  {
    "baseUrl": "http://localhost:8080",
    "apiKey": "env:LOCAL_API_KEY",
    "style": "openai"
  }
]
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `OPENAI_API_KEY` | Used when provider has `"apiKey": "env:OPENAI_API_KEY"` |
| `ANTHROPIC_API_KEY` | Used when provider has `"apiKey": "env:ANTHROPIC_API_KEY"` |

## Workspace

Agent behavior is customized via files in `~/.woclaw/workspace/`:

| File | Purpose |
|------|---------|
| `AGENTS.md` | Agent behavior instructions |
| `SOUL.md` | Agent identity / personality |
| `TOOLS.md` | Tool usage guidelines |
| `skills/<name>/SKILL.md` | Skills (loaded automatically) |

## Architecture

```
Client (WebChat / CLI)
       │
       ▼
┌─────────────────────┐
│   Gateway (WS)      │ ← Bun.serve() HTTP + WebSocket
│   Session Manager    │
│   Message Router     │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│   Agent Runtime     │ ← ReAct loop: prompt → LLM → tools → response
│   Model Adapters    │   OpenAI / Anthropic
│   Tool Registry     │   builtin + MCP（可扩展）
└─────────────────────┘
```

## Supported Models

Model name is set in `agent.model`; the API shape is determined by the active provider’s `style`:

- **openai style:** `gpt-4o`, `gpt-4o-mini`, `o1`, or your backend’s model id.
- **anthropic style:** `claude-sonnet-4-20250514`, `claude-opus-4-0-20250514`, etc.

## License

MIT
