## 0. 测试先行
- [x] 0.1 为草案中的所有场景创建对应的测试用例，补充到现有测试用例库
- [x] 0.2 遵循TDD模式，先跑完所有新增测试，确认如预期一样是错误的

## 1. Bootstrap 提取

- [x] 1.1 创建 `src/bootstrap/master-agent.ts`，将 `cli/gateway.ts` 中 Agent 栈组装逻辑（providers 解析、ToolProvider 构建、McpClientManager、createAgentRuntime）提取为 `createAgentStack(config): Promise<AgentStack>`
- [x] 1.2 `cli/gateway.ts` 改为调用 `createAgentStack`，移除内联组装逻辑；确保 gateway 行为不变
- [x] 1.3 将 `resolveApiKey` 重命名/泛化为 `resolveSecret`，更新所有调用点（provider apiKey 解析）

## 2. Channel 抽象层

- [x] 2.1 创建 `src/channels/channel.ts`，定义 `Channel` 接口（name / start / stop）和 `ChannelBridge` 接口（chat / resetSession / abort）
- [x] 2.2 创建 `src/channels/bridge.ts`，实现 `ChannelBridge`：session 映射（`channelName:platformUserId` → sessionId）、agent.run 调用循环、abort 控制
- [x] 2.3 创建 `src/channels/manager.ts`，实现 `ChannelManager`：注册 Channel、startAll / stopAll、错误隔离

## 3. WebChat Channel 适配

- [x] 3.1 创建 `src/channels/webchat/channel.ts`，实现 `Channel` 接口；内部保留现有 WebSocket handler + router 逻辑（从 `gateway/router.ts` 迁入）
- [x] 3.2 更新 `src/gateway/server.ts`，通过 ChannelManager 启动 WebChat Channel，移除对 webchat handler 的直接引用
- [x] 3.3 验证 WebChat 所有 WebSocket 协议方法（chat.send / session.create / session.list / session.reset / chat.abort）行为不变

## 4. 配置扩展

- [x] 4.1 在 `src/config/schema.ts` 中新增 `channels` Zod schema 段（webchat: { enabled }、telegram: { enabled, botToken, allowedUserIds, allowedChatIds }），`channels` 默认值 `{ webchat: { enabled: true } }`
- [x] 4.2 更新 `woclaw.schema.json`，添加 `channels` 属性定义和 telegram 配置的 JSON Schema
- [x] 4.3 更新 `woclaw.config.template.json`，添加 `channels` 段示例（webchat + telegram）
- [x] 4.4 更新 `src/config/defaults.ts`，`channels` 默认只启用 webchat

## 5. Telegram Channel 实现

- [x] 5.1 添加 `grammy` 依赖到 `package.json`
- [x] 5.2 创建 `src/channels/telegram/channel.ts`，实现 Channel 接口：Bot 创建、长轮询启动/停止
- [x] 5.3 实现用户鉴权逻辑：`allowedUserIds` / `allowedChatIds` 过滤
- [x] 5.4 实现消息处理：文本消息 → bridge.chat() → 累积响应 → 发送回用户
- [x] 5.5 实现消息分片：`splitTelegramChunks(text, 4096)` 在换行符处切分，循环 sendMessage
- [x] 5.6 实现 typing 状态：Agent 生成期间定期发送 `sendChatAction("typing")`
- [x] 5.7 实现 `/start` 和 `/reset` 命令处理

## 6. Gateway 集成

- [x] 6.1 更新 `cli/gateway.ts`：使用 createAgentStack + ChannelManager，根据 config.channels 注册 webchat/telegram Channel
- [x] 6.2 启动日志输出已启用渠道列表
- [x] 6.3 SIGINT/SIGTERM 时调用 channelManager.stopAll() + registry.shutdown()

## 7. 验证与质量

- [x] 7.1 运行 `bun run typecheck` 通过
- [x] 7.2 确保所有测试通过（`bun test`）
- [x] 7.3 手动验证：启动 gateway → webchat 正常交互 → 配置 telegram → telegram 交互正常
