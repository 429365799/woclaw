## Context

当前 `dispatch_agent` 工具的 `runSubAgent` 是一个 placeholder，不执行 LLM。即使未来真正执行 LLM，由于 `ToolRegistry.execute` 返回 `Promise<string>`，subagent 的执行过程对前端完全不可见——用户只看到 `tool.call(dispatch_agent)` → 长时间等待 → `tool.result`。

现有架构中的关键约束：
- Runtime 工具执行循环：`await execute(name, args) → string`，然后 `yield tool_result`
- WebSocket 协议只有 master session 的 chunk 事件，无子 agent 事件
- 前端只渲染 master 的 thinking/text/tool 块

## Goals / Non-Goals

**Goals:**
- `runSubAgent` 真正调用 `createAgentRuntime({ mode: "sub-agent" })` 执行 LLM 循环
- subagent 执行过程实时流式传回前端
- 前端在消息流中展示 subagent 卡片（标题 + 运行状态），点击弹窗查看详情
- 并行 subagent 各自独立卡片，同时更新
- 向后兼容：普通工具的 `execute → string` 不受影响

**Non-Goals:**
- 不改变 Telegram channel 的行为（Telegram 不展示 subagent 细节）
- 不实现 subagent 的中断/取消功能（本次仅可视化）
- 不修改 subagent 的工具隔离机制
- 不引入新的外部依赖

## Decisions

### D1: AsyncGenerator 扩展 ToolRegistry.execute 返回类型

**决定**：`ToolRegistry.execute` 返回类型从 `Promise<string>` 变为 `Promise<string | AsyncGenerator<RuntimeChunk, string>>`。

**理由**：相比 event emitter 或 side-channel，AsyncGenerator 天然适配 runtime 的 `yield` 模型。向后兼容——普通工具返回 string 不变，只有 dispatch 返回 generator。

**备选方案**：
- Side-channel（dispatch 直接持有 ws 引用推消息）：耦合 transport 层，非 webchat channel 拿不到事件
- onEvent 回调：可行但需 queue + merge stream 的额外复杂度，且 yield 不能在回调中使用

### D2: 新增 RuntimeChunk 变体而非扁平化子 agent 事件

**决定**：新增三种 RuntimeChunk：`subagent_start`（带 id/type/task）、`subagent_chunk`（包裹一个标准 RuntimeChunk + subAgentId）、`subagent_done`（带 summary）。

**理由**：这种嵌套结构使 router 可以统一处理：收到 `subagent_chunk` 时根据内部 chunk.type 映射到对应的 `subagent.*` WS 方法。避免为每种子事件组合（subagent_thinking, subagent_text, subagent_tool_call...）分别定义 RuntimeChunk 变体。

### D3: 并行 subagent generator 合并策略

**决定**：使用 `Promise.race` 竞争方式合并多个 subagent 的 AsyncGenerator 流。哪个 generator 先产出 chunk 就先 yield，保证用户看到实时交错输出。

**理由**：相比串行执行（简单但违背现有并行设计）或 channel/queue（需额外基础设施），Promise.race 在 vanilla TypeScript 中即可实现，无需引入第三方库。

### D4: Runtime 工具执行循环适配

**决定**：在 runtime 的工具执行位置，检查 execute 返回值。如果是 string 走原逻辑；如果是 AsyncGenerator，手动调 `.next()` 循环直到 done，yield 每个 value，最后以 generator 的 return value 作为 tool_result 内容。

**理由**：`for await...of` 会丢弃 generator 的 return value，所以必须手动 `.next()`。这样 dispatch 的最终摘要仍能正确作为 `tool_result` 传递给 LLM。

### D5: 前端卡片 + Modal 架构

**决定**：
- 收到 `subagent.start` 时在消息流中插入一个 `.subagent-card` 元素（spinner + 标题如 "🤖 browser: 搜索新闻"）
- 每个 subagent 的后续事件缓冲到 JS 状态（`Map<subAgentId, chunks[]>`）
- 点击卡片弹出 modal，modal 内部复用主消息流的渲染逻辑（thinking block、tool block、markdown text）
- `subagent.done` 时将 spinner 换为 ✅
- 如果 modal 正在展示某 subagent 且该 subagent 还在运行，新 chunk 实时追加到 modal

**理由**：复用现有 rendering 函数减少代码量。modal 方式不侵入主消息流的视觉结构，保持主流整洁。

### D6: runSubAgent 的 LLM 执行

**决定**：`runSubAgent` 改为创建 `createAgentRuntime({ mode: "sub-agent", tools: createSubAgentToolRegistry({ allowedCommands: def.allowedCommands }) })`，使用 subagent definition 的 `systemPrompt` 构建初始 session，然后 `for await` 执行结果并 yield 给 parent generator。

**理由**：这使用现有的 `mode: "sub-agent"` 基础设施（受限工具注册表、无 dispatch_agent），不需要新增任何 runtime 机制。

## Risks / Trade-offs

- **[并行 generator 合并的公平性]** → Promise.race 可能导致慢 subagent 的事件被积压。但对 UI 来说这恰好是合理的——用户先看到快的 agent 的进度。
- **[WebSocket 消息量增加]** → subagent 的每个 chunk 都会生成一条 WS 消息。如果 subagent 产出大量细粒度 delta，可能导致消息频率过高。→ 可在未来通过 batching/throttling 优化，但 MVP 不做。
- **[runSubAgent 需要 model/provider 参数]** → 当前 `createAgentRuntime` 需要 `modelId` 和 `provider` 参数。`dispatch.ts` 目前没有这些信息。→ 需要将 model/provider 作为模块级变量在 bootstrap 阶段注入，类似 `setDispatchTracker` 的模式。
- **[subagent 的 systemPrompt 硬编码]** → `SubAgentDefinition.systemPrompt` 目前是字符串或返回字符串的函数。需要确保在创建子 runtime 时正确传入。→ 可通过扩展 `RuntimeOptions` 添加 `systemPromptOverride` 字段实现。
