## ADDED Requirements

### Requirement: dispatch_agent 工具

系统 SHALL 提供 `dispatch_agent` 工具，允许 Master Agent 将任务并行分发给多个子 Agent，并收集摘要结果。

#### Scenario: 分发单个任务

- **WHEN** Master 调用 `dispatch_agent({"agents": [{"type": "browser", "task": "打开雪球搜索讯策科技"}]})`
- **THEN** 系统创建一个 BrowserAgent 子 session
- **AND** 子 Agent 执行任务直到完成
- **AND** 返回子 Agent 输出的 `【摘要】` 文本给 Master

#### Scenario: 并行分发多个任务

- **WHEN** Master 调用 `dispatch_agent({"agents": [{"type": "browser", "task": "任务A"}, {"type": "browser", "task": "任务B"}]})`
- **THEN** 系统同时启动两个子 Agent session（Promise.all）
- **AND** 等待所有子 Agent 完成
- **AND** 返回所有摘要结果的合并字符串

#### Scenario: 子 Agent 未输出摘要标记

- **WHEN** 子 Agent 完成任务但未以 `【摘要】` 开头输出
- **THEN** dispatch_agent fallback 取子 Agent 最后一段 assistant text 作为结果返回

#### Scenario: 子 Agent 执行失败

- **WHEN** 子 Agent 在执行过程中发生错误或超出工具循环上限
- **THEN** dispatch_agent 返回该子 Agent 的错误信息，不影响其他并行子 Agent 的执行

### Requirement: 子 Agent Session 保留

系统 SHALL 为每次子 Agent 调用创建独立 Session，完成后保留该 Session 供追溯。

#### Scenario: 子 Agent Session 元数据

- **WHEN** 系统创建子 Agent session
- **THEN** session 包含 `parentSessionId`（指向触发该子 Agent 的 master session id）
- **AND** session 包含 `agentType`（如 "browser"）

#### Scenario: 列出子 Agent Sessions

- **WHEN** 调用 `SESSION_LIST`
- **THEN** 响应中包含所有子 Agent session，且每个子 session 的 `parentSessionId` 字段可见
