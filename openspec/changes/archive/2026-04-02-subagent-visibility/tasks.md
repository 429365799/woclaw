## 1. 类型与接口扩展

- [x] 1.1 在 `src/agent/runtime.ts` 的 `RuntimeChunk` 联合类型中新增 `subagent_start`、`subagent_chunk`、`subagent_done` 三种变体
- [x] 1.2 在 `src/agent/tools/index.ts` 将 `ToolRegistry.execute` 返回类型从 `Promise<string>` 改为 `Promise<string | AsyncGenerator<RuntimeChunk, string>>`
- [x] 1.3 在 `src/gateway/protocol.ts` 的 `Methods` 中新增 `SUBAGENT_START`、`SUBAGENT_THINKING`、`SUBAGENT_STREAM`、`SUBAGENT_TOOL_CALL`、`SUBAGENT_TOOL_RESULT`、`SUBAGENT_DONE` 六个方法常量

## 2. Runtime 工具执行循环适配

- [x] 2.1 修改 `src/agent/runtime.ts` 的工具执行循环，检测 `execute` 返回值类型：如果是 AsyncGenerator 则手动 `.next()` 消费，逐个 yield chunk，以 return value 作为 tool_result
- [x] 2.2 确保 Promise.all 并行工具执行中，generator 结果在 resolve 后按序 yield

## 3. dispatch 模块实现真正的 SubAgent 执行

- [x] 3.1 在 `src/agent/tools/dispatch.ts` 新增 `setDispatchConfig({ modelId, provider })` 函数，用于注入子 agent 创建所需的 model/provider 配置
- [x] 3.2 在 `src/gateway/start.ts` 的 bootstrap 阶段调用 `setDispatchConfig`，传入当前 agent 使用的 modelId 和 provider
- [x] 3.3 将 `runSubAgent` 改为 `AsyncGenerator`：创建 `createAgentRuntime({ mode: "sub-agent", tools: createSubAgentToolRegistry({ allowedCommands }) })`，构建带 systemPrompt 的子 session，for await 执行并 yield subagent_start / subagent_chunk / subagent_done
- [x] 3.4 将 `executeDispatch` 改为 `AsyncGenerator<RuntimeChunk, string>`：对每个 agent 调用 `runSubAgent` 获取 generator，通过 Promise.race 合并多个并行 generator 流，return 合并摘要
- [x] 3.5 实现 `extractSummary` 逻辑整合：子 agent 完成后从其 assistant 输出中提取 `【摘要】` 文本，如无则 fallback 取最后一段 text

## 4. Router 路由映射

- [x] 4.1 在 `src/gateway/router.ts` 的 chunk 处理循环中新增对 `subagent_start`、`subagent_chunk`、`subagent_done` 的分支，映射为对应的 `subagent.*` WS 事件（根据 subagent_chunk 内部的 chunk.type 拆分为 subagent.thinking / subagent.stream / subagent.tool_call / subagent.tool_result）

## 5. 前端 SubAgent 卡片与弹窗

- [x] 5.1 在 `src/channels/webchat/index.html` 中为 session state 新增 `subAgents: Map<subAgentId, { type, task, status, chunks[] }>` 缓冲结构
- [x] 5.2 处理 `subagent.start` 事件：在消息流中插入 `.subagent-card` 元素（spinner + 类型图标 + 任务标题），初始化缓冲区
- [x] 5.3 处理 `subagent.thinking` / `subagent.stream` / `subagent.tool_call` / `subagent.tool_result` 事件：追加到对应 subAgentId 的 chunks 缓冲区；若 modal 正在展示该 subagent 则实时渲染
- [x] 5.4 处理 `subagent.done` 事件：更新卡片状态（spinner → ✅），标记缓冲区为 completed
- [x] 5.5 实现 modal 弹窗：点击卡片弹出 modal，标题为 "类型: 任务描述"，内容区域复用 thinking/tool/text 渲染逻辑展示缓冲区的 chunks
- [x] 5.6 实现 modal 内实时更新：若 modal 打开且该 subagent 仍在运行，新 chunk 实时追加到 modal 消息流并自动滚动
- [x] 5.7 添加 subagent 卡片和 modal 的 CSS 样式（深色主题匹配现有 UI 风格）

## 6. 类型检查与集成验证

- [x] 6.1 运行 `bun run typecheck` 确保无类型错误
- [ ] 6.2 端到端手动验证：通过 webchat 触发 dispatch_agent，确认卡片出现、modal 可点开、执行过程实时流式展示
