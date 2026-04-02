## ADDED Requirements

### Requirement: SubAgent 卡片展示

系统 SHALL 在 WebChat 消息流中为每个正在执行的子 agent 渲染一个卡片组件，显示子 agent 的类型、任务标题和运行状态。

#### Scenario: 收到 subagent.start 时创建卡片

- **WHEN** WebChat 前端收到 `subagent.start` 事件（含 subAgentId、type、task）
- **THEN** 在当前消息流中插入一个 `.subagent-card` 元素
- **AND** 卡片显示子 agent 类型图标、任务标题和旋转加载动画

#### Scenario: 收到 subagent.done 时更新卡片状态

- **WHEN** WebChat 前端收到 `subagent.done` 事件
- **THEN** 将对应卡片的加载动画替换为完成图标（✅）

#### Scenario: 多个并行 subagent 各自独立卡片

- **WHEN** dispatch_agent 同时启动多个子 agent
- **THEN** 消息流中依次出现多个卡片，各自独立显示状态

### Requirement: SubAgent 详情弹窗

系统 SHALL 支持点击 subagent 卡片后弹出 modal 弹窗，展示该子 agent 的完整执行过程。

#### Scenario: 点击卡片弹出 modal

- **WHEN** 用户点击某个 subagent 卡片
- **THEN** 弹出 modal 弹窗
- **AND** modal 标题为子 agent 类型 + 任务描述
- **AND** modal 内容区域展示该子 agent 的执行消息流

#### Scenario: modal 中显示 thinking 块

- **WHEN** 该子 agent 产出过 thinking delta
- **THEN** modal 中显示可折叠的「思考过程」块（与主消息流的 thinking 块样式一致）

#### Scenario: modal 中显示 tool 调用

- **WHEN** 该子 agent 产出过 tool_call 和 tool_result
- **THEN** modal 中显示工具调用块和结果块（与主消息流的 tool 块样式一致）

#### Scenario: modal 中显示 text 输出

- **WHEN** 该子 agent 产出过 text delta
- **THEN** modal 中显示助手文本消息
- **AND** 子 agent 执行完成后文本通过 Markdown 渲染

#### Scenario: modal 中实时流式更新

- **WHEN** modal 正在展示某个尚未完成的子 agent
- **AND** 该子 agent 产出新的 chunk
- **THEN** 新 chunk 实时追加到 modal 的消息流中
- **AND** modal 自动滚动到底部

#### Scenario: 关闭 modal

- **WHEN** 用户点击 modal 的关闭按钮或 modal 外部区域
- **THEN** modal 关闭
- **AND** 后台继续接收该子 agent 的 chunk 到缓冲区

### Requirement: SubAgent 事件缓冲

系统 SHALL 在前端维护每个子 agent 的事件缓冲区（`Map<subAgentId, chunks[]>`），供 modal 展示和后台更新使用。

#### Scenario: 缓冲子 agent 事件

- **WHEN** 前端收到 subagent.thinking / subagent.stream / subagent.tool_call / subagent.tool_result 事件
- **THEN** 将事件追加到对应 subAgentId 的缓冲区

#### Scenario: 切换 session 时保留缓冲区

- **WHEN** 用户切换到另一个 session
- **THEN** 旧 session 的 subagent 缓冲区保留在 session 状态中
- **AND** 切回时可重新展示
