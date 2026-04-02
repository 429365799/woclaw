## ADDED Requirements

### Requirement: SubAgent RuntimeChunk 扩展

系统 SHALL 在 `RuntimeChunk` 联合类型中新增三种 subagent 事件变体，用于在 runtime 的 yield 管道中传递子 agent 执行进度。

#### Scenario: subagent_start chunk

- **WHEN** 子 agent 开始执行
- **THEN** runtime yield `{ type: "subagent_start", subAgentId: string, agentType: string, task: string }` chunk
- **AND** `subAgentId` 为唯一标识，`agentType` 为子 agent 类型（如 "browser"），`task` 为任务描述

#### Scenario: subagent_chunk 包裹子 agent 事件

- **WHEN** 子 agent 执行过程中产生 text / thinking / tool_call / tool_result / usage 等标准 RuntimeChunk
- **THEN** runtime yield `{ type: "subagent_chunk", subAgentId: string, chunk: RuntimeChunk }` 将其包裹
- **AND** 内部 `chunk` 的类型和字段与标准 RuntimeChunk 一致

#### Scenario: subagent_done chunk

- **WHEN** 子 agent 执行完成（正常结束或出错）
- **THEN** runtime yield `{ type: "subagent_done", subAgentId: string, summary?: string }` chunk
- **AND** `summary` 为子 agent 的最终摘要文本（可选）

### Requirement: ToolRegistry.execute 支持 AsyncGenerator 返回

系统 SHALL 将 `ToolRegistry.execute` 的返回类型扩展为 `Promise<string | AsyncGenerator<RuntimeChunk, string>>`。普通工具仍返回 `string`，只有 `dispatch_agent` 返回 `AsyncGenerator`。

#### Scenario: 普通工具返回 string

- **WHEN** runtime 调用 `execute("bash", args)`
- **THEN** 返回值为 `string`
- **AND** runtime 按原有逻辑处理

#### Scenario: dispatch_agent 返回 AsyncGenerator

- **WHEN** runtime 调用 `execute("dispatch_agent", args)`
- **THEN** 返回值为 `AsyncGenerator<RuntimeChunk, string>`
- **AND** generator 在执行过程中 yield subagent_start / subagent_chunk / subagent_done 事件
- **AND** generator 的 return value 为最终的合并摘要字符串

### Requirement: Runtime 适配 AsyncGenerator 工具结果

系统 SHALL 在工具执行循环中检测 execute 返回值类型。如果是 `AsyncGenerator`，SHALL 逐个 yield 其产出的 chunk，并以 generator 的 return value 作为 tool_result。

#### Scenario: 处理 AsyncGenerator 返回

- **WHEN** runtime 执行 `dispatch_agent` 工具且 execute 返回 AsyncGenerator
- **THEN** runtime 通过 `.next()` 循环消费 generator
- **AND** 每次获得的 `value`（非 done 状态）作为 RuntimeChunk yield 给 caller
- **AND** generator done 时的 return value 作为该 tool_call 的 result 字符串
- **AND** 该 result 字符串被 yield 为 `tool_result` chunk 并追加到 session history

#### Scenario: Promise.all 并行工具不受影响

- **WHEN** 一轮中有多个 tool_call 且其中一个为 dispatch_agent
- **THEN** 所有工具仍 Promise.all 并行执行
- **AND** dispatch_agent 的 generator 事件在其 Promise resolve 后按序 yield

### Requirement: 并行 SubAgent Generator 合并

系统 SHALL 将多个并行子 agent 的 AsyncGenerator 流通过 Promise.race 策略合并为单一交错流。

#### Scenario: 两个并行 subagent 交错输出

- **WHEN** dispatch_agent 同时启动 subagent A 和 subagent B
- **THEN** A 和 B 的 chunk 按实际产出时间交错 yield
- **AND** 各自的 subagent_start 在开始时 yield，subagent_done 在结束时 yield
- **AND** generator 的最终 return value 为所有 subagent 结果的合并字符串

#### Scenario: 单个 subagent 失败不阻塞其他

- **WHEN** dispatch_agent 同时启动 subagent A 和 subagent B，A 执行出错
- **THEN** A 的 subagent_done 携带错误信息
- **AND** B 继续正常执行并产出 chunk
- **AND** 最终合并结果包含 A 的错误和 B 的正常摘要

### Requirement: WebSocket SubAgent 事件协议

系统 SHALL 在 WebSocket 协议中新增 subagent 系列事件方法，将 RuntimeChunk 中的 subagent 事件转换为前端可消费的 WS 消息。

#### Scenario: subagent.start 事件

- **WHEN** router 收到 `subagent_start` RuntimeChunk
- **THEN** 通过 WebSocket 发送 `{ method: "subagent.start", params: { sessionId, subAgentId, type, task } }`

#### Scenario: subagent.thinking 事件

- **WHEN** router 收到 `subagent_chunk` 且内部 chunk.type 为 "thinking"
- **THEN** 通过 WebSocket 发送 `{ method: "subagent.thinking", params: { sessionId, subAgentId, delta } }`

#### Scenario: subagent.stream 事件

- **WHEN** router 收到 `subagent_chunk` 且内部 chunk.type 为 "text"
- **THEN** 通过 WebSocket 发送 `{ method: "subagent.stream", params: { sessionId, subAgentId, delta } }`

#### Scenario: subagent.tool_call 事件

- **WHEN** router 收到 `subagent_chunk` 且内部 chunk.type 为 "tool_call"
- **THEN** 通过 WebSocket 发送 `{ method: "subagent.tool_call", params: { sessionId, subAgentId, name, arguments } }`

#### Scenario: subagent.tool_result 事件

- **WHEN** router 收到 `subagent_chunk` 且内部 chunk.type 为 "tool_result"
- **THEN** 通过 WebSocket 发送 `{ method: "subagent.tool_result", params: { sessionId, subAgentId, name, result } }`

#### Scenario: subagent.done 事件

- **WHEN** router 收到 `subagent_done` RuntimeChunk
- **THEN** 通过 WebSocket 发送 `{ method: "subagent.done", params: { sessionId, subAgentId, summary? } }`
