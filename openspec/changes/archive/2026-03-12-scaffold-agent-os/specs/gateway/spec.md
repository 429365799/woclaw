## ADDED Requirements

### Requirement: WebSocket 服务启动

系统 SHALL 使用 `Bun.serve()` 启动 HTTP + WebSocket 复合服务器。

#### Scenario: 启动并监听连接

- **WHEN** Gateway 启动
- **THEN** 服务器在指定端口监听 HTTP 请求和 WebSocket 升级请求
- **AND** HTTP 根路径返回 WebChat 静态页面

#### Scenario: WebSocket 连接握手

- **WHEN** 客户端发起 WebSocket 连接到 `ws://host:port/ws`
- **THEN** Gateway 完成握手并为该连接分配一个 client ID

### Requirement: WebSocket 消息协议

系统 SHALL 使用 JSON 格式的消息协议，每条消息包含 `method` 和可选的 `id`、`params` 字段。

#### Scenario: 接收合法消息

- **WHEN** 客户端发送 `{"method": "chat.send", "id": "1", "params": {"message": "hello"}}`
- **THEN** Gateway 解析消息并路由到对应处理函数

#### Scenario: 接收非法消息

- **WHEN** 客户端发送无法解析为 JSON 的文本
- **THEN** Gateway 返回错误消息 `{"error": "invalid_message"}`

### Requirement: Session 管理

系统 SHALL 维护内存中的 Session 存储，每个 Session 包含唯一 ID、对话历史和元数据。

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

系统 SHALL 将 `chat.send` 消息路由到 Agent Runtime 处理，并将 Agent 响应流式推送回客户端。

#### Scenario: 路由用户消息到 Agent

- **WHEN** 客户端发送 `{"method": "chat.send", "params": {"sessionId": "<id>", "message": "hello"}}`
- **THEN** Gateway 将消息传递给 Agent Runtime
- **AND** Agent 的流式响应通过 `{"method": "chat.stream", "params": {"delta": "..."}}` 推送给客户端

#### Scenario: 中止正在进行的生成

- **WHEN** 客户端发送 `{"method": "chat.abort", "params": {"sessionId": "<id>"}}`
- **THEN** Gateway 取消该 Session 的当前 Agent 调用
