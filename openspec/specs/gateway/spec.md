## Requirements

### Requirement: WebSocket 服务启动

系统 SHALL 使用 `Bun.serve()` 启动 HTTP + WebSocket 复合服务器，并通过 ChannelManager 启动所有已启用的 Channel。Gateway 启动时 SHALL 同时启动 control plane Unix socket 服务和 RuntimeTracker。

#### Scenario: 启动并监听连接

- **WHEN** Gateway 启动
- **THEN** 服务器在指定端口监听 HTTP 请求和 WebSocket 升级请求
- **AND** ChannelManager 启动所有已启用的 Channel（包括 webchat、telegram 等）
- **AND** HTTP 根路径返回 WebChat 静态页面
- **AND** control plane 在 `~/.woclaw/gateway.sock` 上监听管理命令
- **AND** RuntimeTracker 开始追踪 agent run 状态

#### Scenario: WebSocket 连接握手

- **WHEN** 客户端发起 WebSocket 连接到 `ws://host:port/ws`
- **THEN** Gateway 完成握手并为该连接分配一个 client ID

#### Scenario: 启动时输出渠道信息

- **WHEN** Gateway 启动完成
- **THEN** 日志输出所有已启用渠道的名称列表

#### Scenario: Channel 启动失败不阻塞 Gateway

- **WHEN** 某个 Channel 启动失败（如 Telegram token 无效）
- **THEN** Gateway 继续运行，其他 Channel 正常工作
- **AND** 错误信息输出到日志

### Requirement: WebSocket 消息协议

系统 SHALL 使用 JSON 格式的消息协议，每条消息包含 `method` 和可选的 `id`、`params` 字段。

#### Scenario: 接收合法消息

- **WHEN** 客户端发送 `{"method": "chat.send", "id": "1", "params": {"message": "hello"}}`
- **THEN** Gateway 解析消息并路由到对应处理函数

#### Scenario: 接收非法消息

- **WHEN** 客户端发送无法解析为 JSON 的文本
- **THEN** Gateway 返回错误消息 `{"error": "invalid_message"}`

### Requirement: Session 管理

系统 SHALL 维护内存中的 Session 存储，每个 Session 包含唯一 ID、对话历史和元数据。Session 由 ChannelBridge 按 `channelName:platformUserId` 自动管理，WebSocket 客户端仍可通过协议手动管理 Session。

#### Scenario: 创建新 Session

- **WHEN** 客户端发送 `{"method": "session.create"}`
- **THEN** Gateway 创建新 Session 并返回 `{"id": "req-id", "result": {"sessionId": "<uuid>"}}`

#### Scenario: 列出 Sessions

- **WHEN** 客户端发送 `{"method": "session.list"}`
- **THEN** Gateway 返回所有 Session 的 ID 和元数据列表

#### Scenario: 重置 Session

- **WHEN** 客户端发送 `{"method": "session.reset", "params": {"sessionId": "<id>"}}`
- **THEN** Gateway 清空该 Session 的对话历史，保留 Session ID

### Requirement: 消息路由

系统 SHALL 将 `chat.send` 消息路由到 Agent Runtime 处理，并将 Agent 响应流式推送回客户端。路由过程中 SHALL 通过 RuntimeTracker 追踪 run 状态。Router SHALL 处理新增的 subagent RuntimeChunk 类型，将其映射为对应的 WebSocket 事件。

#### Scenario: 路由用户消息到 Agent

- **WHEN** 客户端发送 `{"method": "chat.send", "params": {"sessionId": "<id>", "message": "hello"}}`
- **THEN** Gateway 将消息传递给 Agent Runtime
- **AND** RuntimeTracker 注册一个 active master run
- **AND** Agent 的流式响应通过 `{"method": "chat.stream", "params": {"delta": "..."}}` 推送给客户端
- **AND** run 完成后 RuntimeTracker 将其标记为 completed

#### Scenario: 路由 subagent_start chunk

- **WHEN** runtime yield `subagent_start` chunk
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.start", params: { sessionId, subAgentId, type, task } }`

#### Scenario: 路由 subagent_chunk chunk

- **WHEN** runtime yield `subagent_chunk` chunk（内部为 thinking 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.thinking", params: { sessionId, subAgentId, delta } }`
- **WHEN** runtime yield `subagent_chunk` chunk（内部为 text 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.stream", params: { sessionId, subAgentId, delta } }`
- **WHEN** runtime yield `subagent_chunk` chunk（内部为 tool_call 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.tool_call", params: { sessionId, subAgentId, name, arguments } }`
- **WHEN** runtime yield `subagent_chunk` chunk（内部为 tool_result 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.tool_result", params: { sessionId, subAgentId, name, result } }`

#### Scenario: 路由 subagent_done chunk

- **WHEN** runtime yield `subagent_done` chunk
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.done", params: { sessionId, subAgentId, summary? } }`

#### Scenario: 中止正在进行的生成

- **WHEN** 客户端发送 `{"method": "chat.abort", "params": {"sessionId": "<id>"}}`
- **THEN** Gateway 取消该 Session 的当前 Agent 调用
- **AND** RuntimeTracker 将对应 run 标记为 aborted

### Requirement: WebSocket SubAgent 协议方法

系统 SHALL 在 `Methods` 常量中新增 subagent 系列方法名。

#### Scenario: 协议方法完备

- **WHEN** 引用 `Methods` 常量
- **THEN** 包含 `SUBAGENT_START: "subagent.start"`、`SUBAGENT_THINKING: "subagent.thinking"`、`SUBAGENT_STREAM: "subagent.stream"`、`SUBAGENT_TOOL_CALL: "subagent.tool_call"`、`SUBAGENT_TOOL_RESULT: "subagent.tool_result"`、`SUBAGENT_DONE: "subagent.done"` 六个新方法
