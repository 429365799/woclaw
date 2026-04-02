# Woclaw

**个人 AI 助理操作系统** — 用 Bun + TypeScript 打造的网关 + Agent 运行时：WebSocket 会话、ReAct 工具循环、技能包与 MCP 扩展。理念参考 [OpenClaw](https://github.com/openclaw/openclaw)。

[English](README.md)

### 技能与经验库可动态增长

在 `~/.woclaw/workspace/skills/` 下新增目录与 `SKILL.md`，或由对话中调用 **`save_workspace_skill`** 把排障步骤、规范沉淀成技能；网关会从工作区**自动加载**，WebChat 侧边栏可浏览——**无需改代码、不用重新发布**。再配合可选的**记忆与上下文压缩**，用法与「经验」可以越积越顺手。

---

## 已经支持什么

- **网关** — HTTP + WebSocket（`bun run src/index.ts gateway`），默认 WebChat：`http://127.0.0.1:10045/`
- **Agent 运行时** — 对接 **OpenAI 兼容**或 **Anthropic 兼容** API；内置工具 + **MCP**（stdio / HTTP）
- **渠道** — WebChat；**Telegram** 机器人（配置中按需开启）
- **工作区与技能** — `AGENTS.md`、`SOUL.md`、`TOOLS.md` 与自动扫描的 `skills/*/SKILL.md`；支持 **`save_workspace_skill`** 从对话写入技能，形成可复用的经验库
- **命令行** — `gateway`、`agent`、`config`、`onboard`、`channel test`，以及网关守护相关子命令
- **配置** — `~/.woclaw/woclaw.json`，配套 **[JSON Schema](woclaw.schema.json)** 与 **[配置模板](woclaw.config.template.json)**，类型由 Zod 校验
- **记忆与上下文** — 可选向量嵌入 + 分层记忆预算（`contextCompression`、`memory`）

## 界面速览

**主流程展示** — WebChat 中工具调用、思考过程与子任务分派。

![主流程展示](images/main.png)

**子 Agent 运行展示** — 子 Agent（如浏览器）逐步执行与中间输出。

![子 Agent 运行展示](images/subagent.png)

**执行结果展示** — 工具运行后的结构化结果与卡片式呈现。

![执行结果展示](images/result.png)

## 后续可能会做什么

更多渠道适配、多 Agent 编排增强、控制面体验与自托管生产化打磨 — 以本仓库与 [`openspec/`](openspec/) 中的契约为准，持续演进。

## 安装与启动

```bash
git clone https://github.com/429365799/woclaw.git && cd woclaw
bun install
bun run src/index.ts onboard
```

设置 API Key（需与 `providers` 里 `env:…` 一致）：

```bash
export OPENAI_API_KEY="sk-..."
# 或: export ANTHROPIC_API_KEY="sk-ant-..."
```

可选：指定模型

```bash
bun run src/index.ts config set agent.model "gpt-4o"
```

启动网关：

```bash
bun run src/index.ts gateway
# 或: bun run dev
# 自定义端口: bun run src/index.ts gateway --port 3000
```

执行 `bun link` 后可全局使用 `woclaw gateway`、`woclaw config` 等命令。

## 配置速查

| 配置块 | 作用 |
|--------|------|
| `agent.model` | 默认对话模型名 |
| `agents` | 分角色模型与 `provider` id（如 `master`、`default`） |
| `providers[]` | `baseUrl`、`apiKey`（`env:变量名` 或明文）、`style`：`openai` / `anthropic` |
| `gateway` | `port`、`bind`：`loopback` / `all`、`verbose` |
| `channels.webchat` | `enabled` |
| `channels.telegram` | `enabled`、`botToken`、`allowedUserIds`、`allowedChatIds`、TLS 校验开关 |
| `mcpServers` | 具名 MCP：`stdio`（`command` / `args` / `env`）或 `http`（`url`） |
| `contextCompression` | `embedding`（关联 provider、模型、维度）、`memory` 各层预算 |
| `memory` | 顶层记忆默认值（可与 `contextCompression.memory` 配合） |
| `embedding` | 顶层嵌入引用（与压缩块并存时优先覆盖） |
| `network.proxy` | 可选 HTTP(S) 代理 |
| `workspace.path` | 自定义工作区目录 |

**路径约定：** 配置文件 `~/.woclaw/woclaw.json`；网关启动会确保 **`~/.woclaw/temp/`** 存在，作为截图与工具中间产物的统一临时目录（勿随意往 `skills` 等路径塞临时文件）。

**常见环境变量：** 配置里写 `env:OPENAI_API_KEY` / `env:ANTHROPIC_API_KEY` / `env:TELEGRAM_BOT_TOKEN` 时，需在环境中导出对应变量。

## 常用脚本

| 脚本 | 命令 |
|------|------|
| 开发起网关 | `bun run dev` |
| 类型检查 | `bun run typecheck` |
| 测试 | `bun test` |

## 许可证

MIT
