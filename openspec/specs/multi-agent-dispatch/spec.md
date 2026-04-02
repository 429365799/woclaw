## Requirements

### Requirement: dispatch_agent 工具

系统 SHALL 提供 `dispatch_agent` 工具，允许 Master Agent 将任务并行分发给多个子 Agent。子 Agent SHALL 通过 `createAgentRuntime({ mode: "sub-agent" })` 真正执行 LLM 循环，并将执行过程的 RuntimeChunk 以 AsyncGenerator 形式流式返回。`executeDispatch` SHALL 返回 `AsyncGenerator<RuntimeChunk, string>` 而非 `Promise<string>`。

#### Scenario: 分发单个任务

- **WHEN** Master 调用 `dispatch_agent({"agents": [{"type": "browser", "task": "打开雪球搜索讯策科技"}]})`
- **THEN** 系统创建一个 BrowserAgent 子 session
- **AND** 使用 `createAgentRuntime({ mode: "sub-agent" })` 创建子 agent runtime
- **AND** 子 agent 的 systemPrompt 来自 `SubAgentDefinition.systemPrompt`
- **AND** 子 agent 的工具注册表通过 `createSubAgentToolRegistry({ allowedCommands })` 构建
- **AND** generator 先 yield `subagent_start`，执行中 yield `subagent_chunk`，结束时 yield `subagent_done`
- **AND** generator return value 为子 Agent 输出的 `【摘要】` 文本

#### Scenario: 并行分发多个任务

- **WHEN** Master 调用 `dispatch_agent({"agents": [{"type": "browser", "task": "任务A"}, {"type": "browser", "task": "任务B"}]})`
- **THEN** 系统同时启动两个子 Agent 的 AsyncGenerator
- **AND** 通过 Promise.race 合并两个 generator 的输出为单一交错流
- **AND** 等待所有子 Agent 完成
- **AND** generator return value 为所有摘要结果的合并字符串

#### Scenario: 子 Agent 未输出摘要标记

- **WHEN** 子 Agent 完成任务但未以 `【摘要】` 开头输出
- **THEN** dispatch_agent fallback 取子 Agent 最后一段 assistant text 作为结果返回

#### Scenario: 子 Agent 执行失败

- **WHEN** 子 Agent 在执行过程中发生错误或超出工具循环上限
- **THEN** generator yield `subagent_done` 并携带错误信息
- **AND** 不影响其他并行子 Agent 的执行

### Requirement: 子 Agent Session 保留

系统 SHALL 为每次子 Agent 调用创建独立 Session，完成后保留该 Session 供追溯。

#### Scenario: 子 Agent Session 元数据

- **WHEN** 系统创建子 Agent session
- **THEN** session 包含 `parentSessionId`（指向触发该子 Agent 的 master session id）
- **AND** session 包含 `agentType`（如 "browser"）

#### Scenario: 列出子 Agent Sessions

- **WHEN** 调用 `SESSION_LIST`
- **THEN** 响应中包含所有子 Agent session，且每个子 session 的 `parentSessionId` 字段可见

### Requirement: dispatch 模块 bootstrap 注入

系统 SHALL 提供 `setDispatchConfig` 函数，在 gateway 启动阶段将 `modelId` 和 `provider` 注入到 dispatch 模块，供 `runSubAgent` 创建子 agent runtime 时使用。

#### Scenario: bootstrap 注入 model 配置

- **WHEN** gateway 启动且调用 `setDispatchConfig({ modelId, provider })`
- **THEN** dispatch 模块保存该配置
- **AND** 后续 `runSubAgent` 调用时使用该配置创建子 agent runtime

#### Scenario: 未注入配置时 runSubAgent 返回错误

- **WHEN** `runSubAgent` 被调用但 `setDispatchConfig` 未被调用
- **THEN** generator yield `subagent_done` 并返回错误信息 "dispatch config not initialized"
