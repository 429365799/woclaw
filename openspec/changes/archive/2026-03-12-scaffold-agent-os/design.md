## Context

当前 workspace (`/Users/a1/workspace/woclaw/`) 是一个空项目，仅有 OpenSpec 工作流配置。目标是在此搭建一个仿 OpenClaw 架构的 AI Agent OS MVP 雏形。

OpenClaw 的核心架构模式：
- **Gateway 中心化**：单一 WebSocket 控制平面统一管理所有通道、session、工具、事件
- **CLI 即入口**：所有操作通过 CLI 触发（`openclaw gateway`、`openclaw agent`...）
- **Session 模型**：每个对话是一个 session，有独立的上下文和状态
- **Workspace + Skills**：通过文件注入（AGENTS.md/SOUL.md）定制 Agent 行为
- **插件化通道**：消息通道作为可插拔模块

技术约束：
- 使用 Bun 而非 Node.js（原生 TS、内置 WebSocket/HTTP/SQLite）
- 项目与 OpenSpec 工作流共存于同一目录
- MVP 阶段不追求功能完整性，优先跑通核心链路

## Goals / Non-Goals

**Goals:**

- 搭建可运行的项目骨架，`bun run dev` 能启动 Gateway
- CLI 能执行基本命令（`woclaw gateway`、`woclaw agent --message "hello"`）
- Gateway 接受 WebSocket 连接，管理 sessions
- Agent 能调用至少一个 LLM（OpenAI/Claude），完成一轮对话
- 配置系统能读写 `~/.woclaw/woclaw.json`
- Skills 能从 workspace 目录加载
- WebChat 能通过浏览器与 Agent 对话

**Non-Goals:**

- 不做多通道（微信/钉钉/Telegram 等），MVP 只有 WebChat
- 不做伴侣 App（macOS/iOS/Android）
- 不做语音唤醒 / Canvas / A2UI
- 不做多 Agent 路由（MVP 只有单 Agent）
- 不做沙箱安全隔离
- 不做 MCP 支持
- 不做插件系统（MVP 阶段 skills 够用）
- 不做持久化 session 存储（内存即可）
- 不做用户认证/配对机制

## Decisions

### Decision 1: Bun 全栈，不兼容 Node

**选择**: 完全基于 Bun runtime，不考虑 Node.js 兼容

**理由**:
- Bun 原生支持 TypeScript，无需编译步骤
- `Bun.serve()` 内置 HTTP + WebSocket，无需额外依赖
- `Bun.file()` / `Bun.write()` 简化文件操作
- Bun 自动加载 `.env`，无需 dotenv
- MVP 阶段不需要 Node 生态的广度

**替代方案**: Node + tsx（和 OpenClaw 一致），但增加了构建复杂度

### Decision 2: 单进程架构（Gateway + Agent 同进程）

**选择**: Gateway 和 Agent Runtime 运行在同一个 Bun 进程中

**理由**:
- MVP 阶段简化部署和调试
- OpenClaw 的 Gateway + Pi Agent RPC 分离对 MVP 过度复杂
- 后续可拆分为独立进程（通过 RPC）

**替代方案**: Gateway 和 Agent 分进程 RPC 通信（OpenClaw 模式），但 MVP 不需要

### Decision 3: 项目目录结构

**选择**: 扁平 src 结构，按功能模块分目录

```
src/
├── index.ts              # 入口
├── cli/                  # CLI 命令
│   ├── index.ts          # commander 注册
│   ├── gateway.ts        # woclaw gateway
│   ├── agent.ts          # woclaw agent
│   └── config.ts         # woclaw config
├── gateway/              # WebSocket 控制平面
│   ├── server.ts         # Bun.serve() HTTP + WS
│   ├── session.ts        # Session CRUD
│   ├── router.ts         # 消息路由
│   └── protocol.ts       # WS 消息类型定义
├── agent/                # Agent Runtime
│   ├── runtime.ts        # 主循环: prompt → LLM → tool → response
│   ├── tools/            # 内置工具
│   │   ├── index.ts      # 工具注册表
│   │   └── bash.ts       # Shell 执行工具
│   └── models.ts         # 模型适配器 (OpenAI/Claude)
├── channels/             # 消息通道
│   └── webchat/          # WebChat
│       ├── handler.ts    # WS 消息处理
│       └── index.html    # 静态 Web UI
├── skills/               # Skills 系统
│   └── loader.ts         # 扫描并加载 SKILL.md
├── config/               # 配置系统
│   ├── schema.ts         # zod schema 定义
│   ├── loader.ts         # 读取/合并/写入配置
│   └── defaults.ts       # 默认配置值
└── workspace/            # Workspace 管理
    └── index.ts          # 读取 AGENTS.md/SOUL.md/TOOLS.md
```

**理由**: 和 OpenClaw 的 `src/` 结构类似，每个模块职责清晰，易于后续拆分为独立包

### Decision 4: WebSocket 协议设计（仿 OpenClaw Gateway Protocol）

**选择**: JSON 消息协议，每条消息有 `method` + `params` 结构

```typescript
interface WsMessage {
  id?: string           // 请求 ID（用于 request-response）
  method: string        // 方法名
  params?: Record<string, unknown>
}

// 核心方法:
// chat.send        — 发送消息给 Agent
// chat.abort       — 取消当前生成
// chat.stream      — Agent 流式响应（server → client）
// session.list     — 列出 sessions
// session.create   — 创建 session
// session.reset    — 重置 session
// tool.call        — 工具调用事件（server → client）
// tool.result      — 工具执行结果（server → client）
```

**理由**: 和 OpenClaw 的 Gateway WS 协议模式一致，可扩展性强

### Decision 5: Agent Runtime 工具循环

**选择**: 标准的 ReAct 循环：`prompt → LLM → (tool_call → tool_result)* → final_response`

```
用户消息
    │
    ▼
┌─────────────┐
│ 构建 Prompt  │ ← workspace files + skills + history
└──────┬──────┘
       │
       ▼
┌─────────────┐     ┌──────────────┐
│  调用 LLM    │────▶│ tool_call?   │
└──────┬──────┘     └──────┬───────┘
       │                   │ Yes
       │ No                ▼
       │            ┌──────────────┐
       ▼            │ 执行 Tool     │
┌─────────────┐     └──────┬───────┘
│ 流式输出     │            │
│ 最终响应     │     ┌──────▼───────┐
└─────────────┘     │ 追加结果到    │
                    │ 对话历史       │
                    └──────┬───────┘
                           │ 循环回 LLM
                           ▼
```

**理由**: 这是 LLM Agent 的标准模式（OpenClaw Pi Agent 也是如此），简单可靠

### Decision 6: 配置分层与路径

**选择**: 三层配置合并

```
默认值 (hardcoded)
    ↓ 覆盖
~/.woclaw/woclaw.json (用户全局配置)
    ↓ 覆盖
CLI 参数 (--port, --model 等)
```

用户数据目录结构:
```
~/.woclaw/
├── woclaw.json           # 主配置
├── sessions/             # Session 持久化（后续）
├── credentials/          # API keys 等
└── workspace/            # Agent workspace
    ├── AGENTS.md
    ├── SOUL.md
    ├── TOOLS.md
    └── skills/
        └── <skill>/SKILL.md
```

**理由**: 和 OpenClaw 的 `~/.openclaw/` 结构对齐，用户直觉一致

### Decision 7: 模型适配器

**选择**: 抽象 `ModelAdapter` 接口，MVP 实现 OpenAI 和 Anthropic 两个适配器

```typescript
interface ModelAdapter {
  chat(params: ChatParams): AsyncIterable<StreamChunk>
  models(): string[]
}
```

**理由**: OpenClaw 支持多模型，我们 MVP 先做两个最常用的，接口设计留好扩展空间

## Risks / Trade-offs

| 风险 | 缓解措施 |
|------|----------|
| Bun 生态不够成熟，某些 npm 包可能不兼容 | MVP 依赖很少，核心用 Bun 原生 API；遇到问题可 fallback 到 Node 兼容层 |
| 单进程架构在高负载下可能成为瓶颈 | MVP 是单用户场景，后续拆分为 Gateway + Agent RPC 即可 |
| Session 存内存，重启丢失 | MVP 可接受；后续加 SQLite 持久化（Bun 内置 `bun:sqlite`） |
| 与 OpenSpec 文件共存可能造成目录混乱 | `openspec/` 目录和 `src/` 目录互不干扰，`.gitignore` 配好 |
| WebChat UI 过于简陋 | MVP 只需能用，后续可用 shadcn 重做 |
| 安全性（无认证、无沙箱） | MVP 仅本地使用，不暴露到公网；后续再加认证 |

## Open Questions

- 项目名是否确定为 `woclaw`？还是用其他名字？
- 是否需要在 MVP 中支持 `woclaw onboard` 引导式设置？还是先手动配置？
- WebChat UI 是否用 React/Vue，还是纯 HTML + 原生 JS 保持最简？
