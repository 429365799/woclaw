## MODIFIED Requirements

### Requirement: ChannelBridge Agent 桥接

系统 SHALL 提供 `ChannelBridge` 作为 Channel 与 Agent 之间的桥接层，封装 session 管理和 Agent 调用循环。

#### Scenario: 发送用户消息并获取流式响应

- **WHEN** Channel 调用 `bridge.chat(channelUserId, text)`
- **THEN** Bridge 自动获取或创建该用户的 Session
- **AND** 将用户消息追加到 Session 历史
- **AND** 调用 `agent.run(session)` 并返回 `AsyncIterable<RuntimeChunk>`

#### Scenario: 创建 Session 时标记 channel

- **WHEN** Bridge 为某个 compositeKey 创建新 Session
- **THEN** Session 的 `channel` 字段 SHALL 设置为 compositeKey 中的渠道名称部分（如 `"telegram"`）

#### Scenario: 重置用户 Session

- **WHEN** Channel 调用 `bridge.resetSession(channelUserId)`
- **THEN** Bridge 重置该用户对应的 Session 历史
- **AND** 下次 `chat()` 调用时使用全新历史

#### Scenario: 中止正在进行的生成

- **WHEN** Channel 调用 `bridge.abort(channelUserId)`
- **THEN** Bridge 取消该用户当前正在进行的 Agent 调用
- **AND** Agent 收到 AbortSignal 后停止生成

### Requirement: Session 映射

系统 SHALL 按 `channelName:platformUserId` 复合键维护 Channel 用户到 Session 的映射。

#### Scenario: 同一用户首次发送消息

- **WHEN** 用户 "telegram:12345" 首次通过 bridge.chat() 发送消息
- **THEN** Bridge 创建新 Session 并建立映射
- **AND** Session 的 `channel` 字段为 `"telegram"`

#### Scenario: 同一用户后续消息

- **WHEN** 用户 "telegram:12345" 再次发送消息
- **THEN** Bridge 复用已有 Session，保持对话历史连续

#### Scenario: 不同渠道同一平台 ID

- **WHEN** webchat 用户 "webchat:abc" 和 telegram 用户 "telegram:abc" 同时存在
- **THEN** 两者使用不同的 Session，互不影响

## ADDED Requirements

### Requirement: Session channel 字段

系统 SHALL 在 Session 接口中包含可选的 `channel` 字段，标识该 session 来自哪个渠道。

#### Scenario: Session 接口包含 channel 字段

- **WHEN** 创建 Session 时传入 `channel` 参数
- **THEN** Session 对象的 `channel` 字段保存该值
- **AND** Agent runtime 在构建 prompt 时可读取此字段

#### Scenario: WebChat 创建 Session 标记 channel

- **WHEN** WebChat router 处理 `session.create` 请求
- **THEN** 创建的 Session 的 `channel` 字段为 `"webchat"`

#### Scenario: CLI 默认 Session 标记 channel

- **WHEN** CLI 模式获取或创建默认 Session
- **THEN** Session 的 `channel` 字段为 `"cli"`

#### Scenario: 未传 channel 的 Session

- **WHEN** 创建 Session 时未传入 `channel` 参数
- **THEN** Session 的 `channel` 字段为 `undefined`
