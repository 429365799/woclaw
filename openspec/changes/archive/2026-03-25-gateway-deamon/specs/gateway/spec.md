## MODIFIED Requirements

### Requirement: WebSocket 服务启动

系统 SHALL 使用 `Bun.serve()` 启动 HTTP + WebSocket 复合服务器。Gateway 启动时 SHALL 同时启动 control plane Unix socket 服务和 RuntimeTracker。

#### Scenario: 启动并监听连接

- **WHEN** Gateway 启动
- **THEN** 服务器在指定端口监听 HTTP 请求和 WebSocket 升级请求
- **AND** HTTP 根路径返回 WebChat 静态页面
- **AND** control plane 在 `~/.woclaw/gateway.sock` 上监听管理命令
- **AND** RuntimeTracker 开始追踪 agent run 状态

#### Scenario: WebSocket 连接握手

- **WHEN** 客户端发起 WebSocket 连接到 `ws://host:port/ws`
- **THEN** Gateway 完成握手并为该连接分配一个 client ID

### Requirement: 消息路由

系统 SHALL 将 `chat.send` 消息路由到 Agent Runtime 处理，并将 Agent 响应流式推送回客户端。路由过程中 SHALL 通过 RuntimeTracker 追踪 run 状态。

#### Scenario: 路由用户消息到 Agent

- **WHEN** 客户端发送 `{"method": "chat.send", "params": {"sessionId": "<id>", "message": "hello"}}`
- **THEN** Gateway 将消息传递给 Agent Runtime
- **AND** RuntimeTracker 注册一个 active master run
- **AND** Agent 的流式响应通过 `{"method": "chat.stream", "params": {"delta": "..."}}` 推送给客户端
- **AND** run 完成后 RuntimeTracker 将其标记为 completed

#### Scenario: 中止正在进行的生成

- **WHEN** 客户端发送 `{"method": "chat.abort", "params": {"sessionId": "<id>"}}`
- **THEN** Gateway 取消该 Session 的当前 Agent 调用
- **AND** RuntimeTracker 将对应 run 标记为 aborted
