## Context

当前 Woclaw 只有单一 `AgentRuntime`：一个 while 循环承担所有规划、执行、搜索、浏览等工作，所有中间过程（tool_call / tool_result）全部累积在同一个 session history 中。随着对话轮次增加，context window 压力线性增长，且模型容易陷入对同一失败操作的无限微调重试。

配置层面：`providers[]` 支持多个 provider，但代码硬取 `providers[0]`，`agent.model` 是全局唯一字段，无法为不同角色指定不同模型。

## Goals / Non-Goals

**Goals:**
- Master Agent 只看到子 Agent 的**摘要**，不看中间执行过程，从根本上控制 context 规模
- 子 Agent 可按需注册，不写死类型，新角色只需加一条定义
- BrowserAgent 工具层面隔离：只允许执行 `agent-browser` 前缀的 bash 命令
- Master 可一次 dispatch 多个子 Agent 并行执行
- 每个 agent 角色可独立绑定 model + provider（按 id 路由）
- 子 Agent session 保留，可通过 parentSessionId 追溯到 master session

**Non-Goals:**
- 子 Agent 之间互相通信（本期只有 Master → SubAgent 单向分发）
- 动态创建新 agent 类型（注册表在代码中定义，不支持运行时热注册）
- 子 Agent 流式输出实时推送到前端（本期子 Agent 运行完毕才返回摘要）

## Decisions

### D1：dispatch_agent 作为普通 Tool

**决策**：dispatch_agent 以 tool 形式暴露给 Master，而非调度层逻辑。

**理由**：Master 通过标准 tool_call 机制决定"何时分发、分发给谁、分发什么任务"，无需改动路由或协议层。Master 的 tool description 中明确写"何时使用"，模型根据描述自主判断简单问题直答、复杂问题 dispatch。

**备选方案**：在 router 层拦截消息、自动路由 → 否决，因为剥夺了 LLM 的规划自主权，Master 无法在一次响应中混合"直接回答 + dispatch"。

**并行实现**：dispatch_agent 的 `agents` 参数是数组，tool 内部用 `Promise.all` 并行运行所有子 Agent；runtime 的 `pendingToolCalls` 循环同样改为并行（`Promise.all`），以支持 Master 在一个 LLM 响应中发出多个 tool_call。

---

### D2：Sub-Agent 注册表（Registry Pattern）

**决策**：用 `SubAgentDefinition` 接口 + 静态注册表数组驱动，不写死 if/else。

```typescript
interface SubAgentDefinition {
  name: string           // registry key，也是 dispatch 时的 type
  description: string    // 写入 dispatch_agent tool description，让 Master 知道何时用它
  systemPrompt: string | (() => Promise<string>)
  allowedCommands?: string[]  // bash 命令白名单（前缀匹配）；undefined = 无限制
  agentConfigKey?: string     // 对应 config.agents.xxx；默认 "default"
}
```

新增 agent 类型只需在 `src/agent/sub-agents/registry.ts` push 一条记录。

---

### D3：工具层面隔离（bash 白名单）

**决策**：`executeBash` 接受可选 `allowedCommands: string[]`，前缀匹配拦截不在白名单内的命令。

```
allowedCommands: ["agent-browser"]
→ "agent-browser open ..." ✓
→ "curl ..." ✗ → 返回错误，不执行
```

**理由**：BrowserAgent 的职责边界明确，通过工具层强制约束比只靠 prompt 更可靠；其他子 Agent 默认不设白名单（`undefined`），行为与现有 bash tool 一致。

---

### D4：多 Provider 路由（按 id 寻址）

**决策**：config schema 新增 `agents` 块替换原 `agent`（**breaking**）：

```json
{
  "agents": {
    "master":  { "model": "claude-3-7-sonnet-20250219", "provider": "anthropic" },
    "browser": { "model": "gpt-4o-mini", "provider": "openai" },
    "default": { "model": "gpt-4o", "provider": "openai" }
  },
  "providers": [
    { "id": "openai",    ... },
    { "id": "anthropic", ... }
  ]
}
```

`resolveProviderById(id, providers)` 按 id 查找，找不到 fallback 到 `providers[0]`（兼容旧配置）。`gateway.ts` 改读 `agents.master`；子 Agent 按 `agentConfigKey` 读对应配置。

**旧 `agent.model` 兼容**：若 `agents` 不存在但 `agent.model` 存在，自动映射为 `agents.default.model`（迁移期兼容）。

---

### D5：子 Agent 摘要约定

**决策**：子 Agent system prompt 末尾统一加约定："完成所有操作后，**必须**以 `【摘要】` 开头输出一段总结（关键结论 + 重要数据），不超过 300 字。"

dispatch_agent tool 执行完后，截取最后一段 assistant text 作为摘要返回给 Master。Master 的 history 中只保留 tool_result（摘要文本），不包含子 Agent 的中间 tool_call / tool_result。

---

### D6：Session 元数据

```typescript
interface Session {
  id: string
  createdAt: Date
  history: ChatMessage[]
  parentSessionId?: string   // 子 session → 父 master session
  agentType?: string         // "master" | "browser" | "default" | ...
}
```

子 Agent session 永久保留在 `sessions` Map 中（本期不做 TTL 清理）。

## Risks / Trade-offs

- **Master LLM 需要足够强**：dispatch_agent 的分发决策完全依赖 LLM 判断，模型能力差时分发策略可能不合理 → 缓解：tool description 写清楚触发条件，提供充分 few-shot 示例
- **子 Agent 摘要质量不可控**：子 Agent 若未按约定输出 `【摘要】`，dispatch tool 会 fallback 取最后一段文本 → 接受，后续可加 structured output 约束
- **并行子 Agent 费用翻倍**：多个子 Agent 同时运行会同时消耗 token → 接受，这是性能 vs 成本的权衡，用户可通过配置不同 agentConfigKey 使用更经济的模型
- **Breaking change**：`agent.model` → `agents.master.model`，现有 config 文件需要迁移 → 缓解：兼容层自动映射旧字段

## Migration Plan

1. 更新 `schema.ts`，新增 `agents` 字段，`agent` 字段标记 deprecated 但保留（迁移期）
2. `loadConfig` 加迁移逻辑：检测到 `agent.model` 存在时自动补充到 `agents.default.model`
3. 更新 `defaults.ts` 使用新结构
4. `gateway.ts` 改读 `agents.master`
5. 用户手动更新 `~/.woclaw/woclaw.json`（文档更新，不自动迁移文件）

## Open Questions

- 子 Agent 的 `MAX_TOOL_LOOPS` 是否需要单独配置？（当前全局 20 次）
- 前端 webchat 是否需要展示子 Agent session 的展开视图？（本期不做，后期需求）
