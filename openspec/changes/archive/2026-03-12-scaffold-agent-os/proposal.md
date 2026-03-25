## Why

需要一个适配个人工作流的 AI Agent 操作系统，类似 [OpenClaw](https://github.com/openclaw/openclaw) 的架构设计，但面向自己的使用场景。OpenClaw 是一个成熟的个人 AI 助手平台（307k stars），具备 Gateway 控制平面、多通道消息、Agent Runtime、Skills 系统等完整能力。当前需要搭建一个 MVP 雏形，复用 OpenClaw 的核心架构模式，使用 Bun + TypeScript 技术栈，为后续扩展打下基础。

## What Changes

- 新建 `woclaw` 项目，基于 Bun + TypeScript 全栈开发
- 搭建 CLI 命令行入口（`woclaw gateway`、`woclaw agent`、`woclaw config`、`woclaw onboard`）
- 实现 WebSocket Gateway 控制平面（Session 管理、消息路由、事件分发）
- 实现 Agent Runtime（LLM 调用 + 工具循环 + Block Streaming）
- 实现配置系统（JSON 配置文件读写，`~/.woclaw/woclaw.json`）
- 实现 Skills 加载系统（workspace skills，`~/.woclaw/workspace/skills/`）
- 实现最简 WebChat 通道（通过 Gateway WS 直接通信）
- 搭建 Workspace 概念（AGENTS.md、SOUL.md、TOOLS.md 注入）

## Capabilities

### New Capabilities

- `cli`: CLI 命令行界面，提供 `gateway`、`agent`、`config`、`onboard` 等子命令，作为系统的主入口
- `gateway`: WebSocket 控制平面，管理 sessions、消息路由、事件分发、客户端连接，是整个系统的中枢
- `agent-runtime`: Agent 运行时，负责 LLM 调用、工具执行循环、流式输出，支持多模型配置
- `config-system`: 配置系统，JSON 文件读写、分层配置合并（默认值 → 用户配置 → 命令行参数）
- `skills-system`: Skills 加载与管理，从 workspace 目录读取 SKILL.md 并注入 Agent 上下文
- `webchat-channel`: WebChat 消息通道，最简的 Web UI 通过 Gateway WS 协议与 Agent 交互
- `workspace`: Workspace 管理，处理 AGENTS.md/SOUL.md/TOOLS.md 等 prompt 文件注入和 workspace 目录结构

### Modified Capabilities

（无 — 这是全新项目，没有已有 capabilities）

## Impact

- **新项目目录**: 在 `/Users/a1/workspace/woclaw/` 下创建完整的 Bun + TypeScript 项目结构
- **依赖**: Bun runtime、commander（CLI）、ws/Bun.serve（WebSocket）、zod（配置校验）
- **配置目录**: `~/.woclaw/` 作为用户数据目录（配置、sessions、workspace、credentials）
- **端口**: Gateway 默认监听 `ws://127.0.0.1:10045`
- **与现有 OpenSpec 工作流共存**: 项目代码和 OpenSpec 变更管理并行存在于同一 workspace
