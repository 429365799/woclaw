## MODIFIED Requirements

### Requirement: WebSocket 服务启动

系统 SHALL 使用 `Bun.serve()` 启动 HTTP + WebSocket 复合服务器，并通过 ChannelManager 启动所有已启用的 Channel。

#### Scenario: 启动并监听连接

- **WHEN** Gateway 启动
- **THEN** 服务器在指定端口监听 HTTP 请求和 WebSocket 升级请求
- **AND** ChannelManager 启动所有已启用的 Channel（包括 webchat、telegram 等）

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
