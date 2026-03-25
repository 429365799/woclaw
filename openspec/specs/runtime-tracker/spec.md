## Purpose

定义 Agent run（master 与 sub-agent）的生命周期追踪、活跃 run 查询、历史保留策略，以及通过 `withTracking` 对 Agent Runtime 的无侵入包装。

## Requirements

### Requirement: AgentRun 生命周期追踪

系统 SHALL 为每个 agent run（master 或 sub-agent）维护完整的生命周期记录，包括创建、状态变更和结束。

#### Scenario: 注册 master agent run

- **WHEN** router 或 bridge 收到新的 chat 请求并开始 agent.run()
- **THEN** RuntimeTracker 创建一条 AgentRun 记录
- **AND** 记录包含：`id`（UUID）、`type`="master"、`sessionId`、`channel`（来源通道标识）、`startedAt`、`status`="llm_streaming"

#### Scenario: 注册 sub-agent run

- **WHEN** dispatch.ts 中 `runSubAgent()` 创建子 agent
- **THEN** RuntimeTracker 创建一条 AgentRun 记录
- **AND** 记录包含：`id`、`type`（如 "browser"）、`sessionId`（子 session）、`parentRunId`（父 run 的 id）、`task`（任务描述）、`startedAt`、`status`="llm_streaming"

#### Scenario: run 状态切换到 tool_executing

- **WHEN** agent run 循环中 LLM 返回 tool_call
- **THEN** RuntimeTracker 将该 run 的 status 更新为 `"tool_executing"`
- **AND** 设置 `currentTool` 为当前执行的工具名

#### Scenario: run 状态切回 llm_streaming

- **WHEN** 工具执行完成，agent 循环进入下一轮 LLM 调用
- **THEN** RuntimeTracker 将该 run 的 status 更新为 `"llm_streaming"`
- **AND** 清除 `currentTool`

#### Scenario: run 正常完成

- **WHEN** agent run 循环结束（LLM 返回最终文本，无更多 tool_call）
- **THEN** RuntimeTracker 将该 run 的 status 更新为 `"completed"`
- **AND** 设置 `endedAt` 为当前时间
- **AND** 将该 run 从 active runs 移入历史队列

#### Scenario: run 因错误结束

- **WHEN** agent run 循环抛出非 AbortError 的异常
- **THEN** RuntimeTracker 将该 run 的 status 更新为 `"errored"`
- **AND** 设置 `error` 为异常消息
- **AND** 设置 `endedAt` 并移入历史队列

#### Scenario: run 被中止

- **WHEN** agent run 因 AbortSignal 被取消
- **THEN** RuntimeTracker 将该 run 的 status 更新为 `"aborted"`
- **AND** 设置 `endedAt` 并移入历史队列

### Requirement: Active Runs 查询

系统 SHALL 提供查询当前所有活跃 run 的接口，返回值包含 run 树状结构。

#### Scenario: 列出所有 active runs

- **WHEN** 调用 `tracker.getActiveRuns()`
- **THEN** 返回所有 status 不为 completed/errored/aborted 的 AgentRun 数组

#### Scenario: active runs 包含父子关系

- **WHEN** 一个 master run 正在执行 dispatch_agent，且有 2 个 sub-agent run 活跃
- **THEN** `getActiveRuns()` 返回 3 条记录
- **AND** 2 条 sub-agent run 的 `parentRunId` 指向 master run 的 `id`

### Requirement: 历史 Runs 保留

系统 SHALL 保留最近完成的 run 记录，使用环形缓冲区策略，默认上限 100 条。

#### Scenario: 历史 run 入队

- **WHEN** 一个 run 状态变为 completed/errored/aborted
- **THEN** 该 run 被追加到历史队列末尾

#### Scenario: 历史队列已满时淘汰最旧记录

- **WHEN** 历史队列已有 100 条记录
- **AND** 新的 run 完成
- **THEN** 移除历史队列中最旧的一条记录
- **AND** 将新 run 追加到末尾

#### Scenario: 查询历史 runs

- **WHEN** 调用 `tracker.getRecentRuns()`
- **THEN** 返回历史队列中的所有 run 记录，按 endedAt 从新到旧排序

### Requirement: withTracking 装饰器

系统 SHALL 提供 `withTracking()` 函数，包装 AgentRuntime 以自动追踪 master agent run 的状态变化，不修改原有 runtime 逻辑。

#### Scenario: 装饰器自动注册和结束 run

- **WHEN** 使用 `withTracking(agent, tracker)` 包装后的 runtime 执行 `run(session)`
- **THEN** run 开始时自动调用 `tracker.startRun()`
- **AND** 每次 yield tool_call chunk 时自动调用 `tracker.updateRun()` 设置 status="tool_executing"
- **AND** 每次 yield tool_result chunk 后自动调用 `tracker.updateRun()` 设置 status="llm_streaming"
- **AND** generator 结束时自动调用 `tracker.endRun()`

#### Scenario: 装饰器不改变 chunk 内容

- **WHEN** 使用 withTracking 包装后的 runtime 执行 run
- **THEN** 所有 yield 的 RuntimeChunk 内容与原始 runtime 完全一致
- **AND** 外部调用者无法区分包装前后的行为差异（除 tracker 副作用外）
