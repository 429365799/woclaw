## Why

SubAgent 执行过程在 webchat 消息流中完全不可见。用户发起 `dispatch_agent` 后只能看到 `tool.call` → 长时间等待 → `tool.result（一段文字）`，无法了解子 agent 正在做什么、执行到哪一步。需要类似 Cursor 的 subagent UI：主消息流中显示任务卡片（标题 + 运行状态），点击后弹出 modal 查看子 agent 的完整执行过程（thinking、text、tool 调用等），实时流式更新。

## What Changes

- `runSubAgent` 从 placeholder 变为真正调用 `createAgentRuntime({ mode: "sub-agent" })` 执行 LLM 循环
- `executeDispatch` 从返回 `Promise<string>` 改为返回 `AsyncGenerator<RuntimeChunk, string>`，在执行过程中 yield subagent 事件
- `ToolRegistry.execute` 返回类型扩展为 `Promise<string | AsyncGenerator<RuntimeChunk, string>>`，向后兼容普通工具
- Runtime 工具执行循环适配 AsyncGenerator 结果：逐个 yield subagent chunks，以 generator return value 作为 tool_result
- 并行 subagent 的多个 generator 通过 `Promise.race` 合并为单一交错流
- `RuntimeChunk` 新增 `subagent_start`、`subagent_chunk`、`subagent_done` 类型
- WebSocket 协议新增 `subagent.start`、`subagent.thinking`、`subagent.stream`、`subagent.tool_call`、`subagent.tool_result`、`subagent.done` 方法
- Router 映射新 chunk 类型到对应 WS 方法
- 前端新增 subagent 卡片组件（spinner + 标题，完成后变 ✅）和 modal 弹窗（内部复用现有消息渲染逻辑）

## Capabilities

### New Capabilities
- `subagent-streaming`: 子 agent 执行过程的流式传输与前端可视化，包括 RuntimeChunk 扩展、协议事件、generator 合并、卡片 UI 和 modal 详情

### Modified Capabilities
- `multi-agent-dispatch`: runSubAgent 改为真正执行 LLM，executeDispatch 改为 AsyncGenerator
- `agent-runtime`: ToolRegistry.execute 返回类型扩展支持 AsyncGenerator，runtime 循环适配
- `webchat-channel`: 新增 subagent 系列 WS 事件处理，前端卡片和 modal UI
- `gateway`: router 映射新 RuntimeChunk 到 WS 方法

## Impact

- `src/agent/runtime.ts`: RuntimeChunk 类型扩展，工具执行循环改造
- `src/agent/tools/index.ts`: ToolRegistry 接口变更
- `src/agent/tools/dispatch.ts`: runSubAgent 真正实现 + executeDispatch 改为 generator
- `src/gateway/protocol.ts`: 新增 SUBAGENT_* 方法常量
- `src/gateway/router.ts`: 新 chunk 到 WS 消息的映射
- `src/channels/webchat/index.html`: 前端 subagent 卡片 + modal UI
- 不影响 Telegram channel（Telegram 不展示 subagent 细节）
