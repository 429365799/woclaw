## MODIFIED Requirements

### Requirement: 消息路由

系统 SHALL 将 `chat.send` 消息路由到 Agent Runtime 处理，并将 Agent 响应流式推送回客户端。路由过程中 SHALL 通过 RuntimeTracker 追踪 run 状态。Router SHALL 处理新增的 subagent RuntimeChunk 类型，将其映射为对应的 WebSocket 事件。

#### Scenario: 路由用户消息到 Agent

- **WHEN** 客户端发送 `{"method": "chat.send", "params": {"sessionId": "<id>", "message": "hello"}}`
- **THEN** Gateway 将消息传递给 Agent Runtime
- **AND** RuntimeTracker 注册一个 active master run
- **AND** Agent 的流式响应通过 `{"method": "chat.stream", "params": {"delta": "..."}}` 推送给客户端
- **AND** run 完成后 RuntimeTracker 将其标记为 completed

#### Scenario: 路由 subagent_start chunk

- **WHEN** runtime yield `subagent_start` chunk
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.start", params: { sessionId, subAgentId, type, task } }`

#### Scenario: 路由 subagent_chunk chunk

- **WHEN** runtime yield `subagent_chunk` chunk（内部为 thinking 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.thinking", params: { sessionId, subAgentId, delta } }`
- **WHEN** runtime yield `subagent_chunk` chunk（内部为 text 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.stream", params: { sessionId, subAgentId, delta } }`
- **WHEN** runtime yield `subagent_chunk` chunk（内部为 tool_call 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.tool_call", params: { sessionId, subAgentId, name, arguments } }`
- **WHEN** runtime yield `subagent_chunk` chunk（内部为 tool_result 类型）
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.tool_result", params: { sessionId, subAgentId, name, result } }`

#### Scenario: 路由 subagent_done chunk

- **WHEN** runtime yield `subagent_done` chunk
- **THEN** router 通过 WebSocket 发送 `{ method: "subagent.done", params: { sessionId, subAgentId, summary? } }`

#### Scenario: 中止正在进行的生成

- **WHEN** 客户端发送 `{"method": "chat.abort", "params": {"sessionId": "<id>"}}`
- **THEN** Gateway 取消该 Session 的当前 Agent 调用
- **AND** RuntimeTracker 将对应 run 标记为 aborted

## ADDED Requirements

### Requirement: WebSocket SubAgent 协议方法

系统 SHALL 在 `Methods` 常量中新增 subagent 系列方法名。

#### Scenario: 协议方法完备

- **WHEN** 引用 `Methods` 常量
- **THEN** 包含 `SUBAGENT_START: "subagent.start"`、`SUBAGENT_THINKING: "subagent.thinking"`、`SUBAGENT_STREAM: "subagent.stream"`、`SUBAGENT_TOOL_CALL: "subagent.tool_call"`、`SUBAGENT_TOOL_RESULT: "subagent.tool_result"`、`SUBAGENT_DONE: "subagent.done"` 六个新方法
