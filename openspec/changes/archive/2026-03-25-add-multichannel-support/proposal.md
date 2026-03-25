## Why

Woclaw 当前只有 WebChat（WebSocket）一种交互入口。用户需要在 Telegram 等即时通讯平台上直接与 Agent 对话，且未来可能扩展到更多渠道（Slack、Discord、微信等）。目前 `gateway/router.ts` 中 Agent 调用循环直接绑定在 `ServerWebSocket<ClientData>` 上，无法被其他渠道复用。需要引入可插拔的 Channel 抽象层，使新增渠道只需实现接口 + 加配置，不破坏已有架构。

## What Changes

- 引入 `Channel` 接口与 `ChannelBridge`（Agent 交互桥接），将"接收用户消息 → 调用 Agent → 流式回传结果"的核心循环从 `router.ts` 中提取为可复用的 bridge
- 将现有 WebChat 重构为标准 Channel 实现（`webchat`），保持行为完全不变
- 新增 Telegram Channel 实现（`telegram`），通过 grammY 长轮询接收消息
- 从 `cli/gateway.ts` 提取 Agent 栈组装逻辑为公共 bootstrap 函数，供 Gateway 统一调用
- Gateway 启动时根据 `channels` 配置决定启用哪些渠道，单进程内管理所有 Channel 生命周期
- 配置系统新增 `channels` 顶层段，按渠道名配置参数；每个渠道默认 `enabled: true`
- 统一 secret 解析：将 `resolveApiKey` 泛化为 `resolveSecret`，Telegram bot token 等同样支持 `env:VAR` 语法

## Capabilities

### New Capabilities
- `channel-adapter`：可插拔 Channel 接口定义、ChannelBridge（Agent 桥接）、Channel 生命周期管理器、每渠道 session 映射
- `telegram-channel`：Telegram Bot 实现——长轮询、鉴权（allowedUserIds / allowedChatIds）、消息分片（4096 字符限制）、/start /reset 命令

### Modified Capabilities
- `gateway`：Gateway 从硬编码 WebChat 改为通过 Channel 管理器启动所有已启用渠道
- `webchat-channel`：WebChat 成为标准 Channel 实现（接口适配，外部行为不变）
- `config-system`：新增 `channels` 配置段及 schema
- `cli`：`woclaw gateway` 启动时打印已启用渠道列表

## Impact

- **代码**：`src/gateway/router.ts` 中 Agent 调用循环提取到 bridge；`src/gateway/server.ts` 改为通过 channel manager 启动渠道；`src/channels/webchat/` 适配 Channel 接口
- **新文件**：`src/channels/channel.ts`（接口）、`src/channels/manager.ts`（生命周期）、`src/channels/bridge.ts`（Agent 桥接）、`src/channels/telegram/`（Telegram 实现）、`src/bootstrap/master-agent.ts`（Agent 栈组装）
- **依赖**：新增 `grammy`（Telegram Bot 框架，TypeScript 原生，Bun 兼容）
- **配置**：`woclaw.schema.json`、`src/config/schema.ts`、`woclaw.config.template.json` 均需更新 `channels` 段
- **向后兼容**：无 `channels` 配置时默认只启用 webchat，行为与当前完全一致；无 breaking change
