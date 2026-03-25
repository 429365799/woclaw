## Context

Woclaw Gateway 当前在单进程中启动 HTTP + WebSocket 服务，`server.ts` 硬编码引入 webchat handler，`router.ts` 的 `handleMessage` 将 Agent 调用循环直接绑定在 `ServerWebSocket<ClientData>` 类型上。Agent 栈（provider、tool registry、MCP）的组装逻辑内联在 `cli/gateway.ts` 的 action 回调中。

这意味着：
- 添加新渠道（Telegram）需要复制 Agent 调用循环的全部代码
- 无法在同一进程中同时运行多个渠道
- Agent 栈组装逻辑无法被复用

## Goals / Non-Goals

**Goals:**
- 定义 Channel 接口，使新渠道只需实现接口并在配置中启用
- 将 Agent 调用循环提取为 ChannelBridge，所有渠道共用
- Gateway 单进程内管理多个 Channel 的生命周期
- 实现 Telegram Channel 作为首个新渠道
- 向后兼容：无 `channels` 配置时行为与当前完全一致

**Non-Goals:**
- 不实现渠道间消息转发或跨渠道会话共享
- 不实现 Telegram webhook 模式（首版仅长轮询，无需公网 HTTPS）
- 不实现群聊高级策略（@bot 触发、群管理命令）
- 不实现持久化 session 存储（继续使用内存 Map）
- 不拆分为多进程架构

## Decisions

### D1: Channel 接口设计

```typescript
interface Channel {
  readonly name: string;
  start(bridge: ChannelBridge): Promise<void>;
  stop(): Promise<void>;
}

interface ChannelBridge {
  chat(channelUserId: string, text: string): AsyncIterable<RuntimeChunk>;
  resetSession(channelUserId: string): void;
}
```

Channel 只关心"如何从平台收发消息"，Bridge 封装"如何调用 Agent"。这样每个新渠道只需约 100 行代码：接收消息 → `bridge.chat()` → 将结果发回平台。

**替代方案：Channel 直接拿 AgentRuntime**——被否决，因为 session 管理、abort 控制、错误处理等逻辑会在每个渠道中重复。

### D2: 单进程多渠道

所有 Channel 在 `woclaw gateway` 同一进程内运行，共享 Agent 栈（provider 连接、MCP client、tool registry）。

**替代方案：每个渠道独立子命令（`woclaw telegram`）**——被否决，因为：
- MCP stdio server 不能被多进程共享
- 多进程意味着多份 Agent 栈初始化开销
- 用户需要管理多个进程的生命周期

### D3: Agent 栈 Bootstrap 提取

从 `cli/gateway.ts` 提取为 `src/bootstrap/master-agent.ts`：

```typescript
interface AgentStack {
  agent: AgentRuntime;
  registry: ToolRegistry;
  mcpManager: McpClientManager;
  shutdown(): Promise<void>;
}

function createAgentStack(config: WoclawConfig): Promise<AgentStack>;
```

Gateway 和未来可能的独立入口均调用此函数。

### D4: Session 映射策略

Bridge 内部按 `channelName:platformUserId` 复合键映射到 Session ID。不同渠道、不同用户各自独立。同一用户在不同渠道的 session 互不相关（简化实现，避免跨渠道身份绑定的复杂性）。

### D5: 配置结构

```json
{
  "channels": {
    "webchat": {
      "enabled": true
    },
    "telegram": {
      "enabled": true,
      "botToken": "env:TELEGRAM_BOT_TOKEN",
      "allowedUserIds": [],
      "allowedChatIds": []
    }
  }
}
```

- 省略 `channels` 时默认只启 webchat（向后兼容）
- `enabled` 默认 `true`，显式 `false` 可禁用
- secret 字段（如 `botToken`）统一使用 `resolveSecret`（泛化自 `resolveApiKey`）

### D6: WebChat 渠道适配

WebChat Channel 内部保留现有 WebSocket router 逻辑，只是从 `Channel.start()` 入口启动，而非被 `server.ts` 直接调用。Gateway 的 `Bun.serve()` 仍存在，但 HTTP/WebSocket 路由改为由 WebChat Channel 注册。

这样做的好处是 webchat 的 WebSocket 协议、session.create/list/reset 等所有 method 行为完全不变，对现有客户端零影响。

### D7: Telegram Bot 框架选型

选择 grammY：TypeScript 原生、类型安全、与 Bun 兼容、活跃维护、支持长轮询和 webhook。替代方案 telegraf 的 TypeScript 支持和维护活跃度不如 grammY。

## Risks / Trade-offs

- **[单进程稳定性]** 一个 Channel 崩溃可能影响其他渠道 → 每个 Channel 的 start/message 循环加 try-catch，错误日志但不终止进程
- **[Telegram 长轮询延迟]** 长轮询有秒级延迟 → 对 AI 对话场景可接受；后续可选 webhook 模式
- **[内存 Session 无持久化]** 进程重启丢失所有 session → 当前已有限制，不在本次范围内解决
- **[配置向后兼容]** 旧配置无 `channels` 段 → 默认行为等同只启 webchat，无迁移成本
