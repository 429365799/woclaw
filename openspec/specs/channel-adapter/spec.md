## Purpose

Channel 适配层定义统一的多渠道接入模型：`Channel` 接口、`ChannelBridge`（Session 与 Agent 调用）、按 `channelName:platformUserId` 的 Session 映射，以及 `ChannelManager` 对启用渠道的生命周期与故障隔离管理，使 WebChat、Telegram 等渠道以相同方式挂接到 Gateway。

## Requirements

### Requirement: Channel 接口定义

系统 SHALL 定义 `Channel` 接口，每个交互渠道 MUST 实现该接口以接入 Agent 系统。

#### Scenario: Channel 接口结构

- **WHEN** 开发者实现一个新渠道
- **THEN** 该渠道 MUST 提供 `name: string`（渠道唯一标识）、`start(bridge: ChannelBridge): Promise<void>`（启动）、`stop(): Promise<void>`（停止）三个成员

#### Scenario: Channel 启动接收 Bridge

- **WHEN** ChannelManager 调用 `channel.start(bridge)`
- **THEN** Channel 通过 bridge 与 Agent 交互，不直接依赖 AgentRuntime 或 Session 模块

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

### Requirement: Channel 生命周期管理

系统 SHALL 提供 ChannelManager 统一管理所有已启用 Channel 的启动和停止。

#### Scenario: 启动所有已启用 Channel

- **WHEN** Gateway 启动时调用 `channelManager.startAll()`
- **THEN** 所有已注册且配置中 `enabled` 不为 `false` 的 Channel 依次启动
- **AND** 启动失败的 Channel 输出错误日志但不阻止其他 Channel 启动

#### Scenario: 停止所有 Channel

- **WHEN** Gateway 收到 SIGINT/SIGTERM
- **THEN** `channelManager.stopAll()` 依次调用每个 Channel 的 `stop()` 方法

#### Scenario: Channel 运行时错误隔离

- **WHEN** 某个 Channel 在运行时抛出未捕获异常
- **THEN** 该 Channel 的错误被记录到日志
- **AND** 其他 Channel 不受影响继续运行
