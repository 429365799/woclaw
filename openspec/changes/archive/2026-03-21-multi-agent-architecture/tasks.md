## 1. Config System 升级（多 Provider 路由）

- [x] 1.1 更新 `src/config/schema.ts`：新增 `agents` 配置块（每个角色含 `model` + 可选 `provider` 字段），保留 `agent` 字段（deprecated）
- [x] 1.2 更新 `src/config/defaults.ts`：默认配置使用新 `agents` 结构（master / default 角色）
- [x] 1.3 更新 `src/config/loader.ts`：实现 `resolveProviderById(id, providers)` 函数，找不到时 fallback providers[0] 并打印警告
- [x] 1.4 在 `loadConfig` 中添加旧配置迁移逻辑：检测到 `agent.model` 存在时映射为 `agents.default.model`
- [x] 1.5 更新 `src/cli/gateway.ts`：改读 `agents.master` 配置（model + provider），替换 `providers[0]` 硬编码

## 2. bash Tool 命令白名单

- [x] 2.1 修改 `src/agent/tools/bash.ts`：`executeBash` 接受可选 `allowedCommands?: string[]` 参数，前缀匹配拦截不在白名单内的命令并返回错误
- [x] 2.2 修改 `src/agent/tools/index.ts`：`createToolRegistry` 接受可选 `options` 参数（含 `allowedCommands`），创建受限的 bash tool 实例

## 3. Sub-Agent 注册表

- [x] 3.1 创建 `src/agent/sub-agents/registry.ts`：定义 `SubAgentDefinition` 接口（name、description、systemPrompt、allowedCommands?、agentConfigKey?）及注册表 Map
- [x] 3.2 创建 `src/agent/sub-agents/browser.ts`：BrowserAgent 定义（allowedCommands: ["agent-browser"]，专注浏览器的 systemPrompt，agentConfigKey: "browser"）
- [x] 3.3 创建 `src/agent/sub-agents/index.ts`：导出 registry，注册 BrowserAgent

## 4. Session 元数据扩展

- [x] 4.1 更新 `src/gateway/session.ts`：Session 接口新增 `parentSessionId?: string` 和 `agentType?: string` 字段
- [x] 4.2 更新 `createSession()` 接受可选 options 参数（parentSessionId、agentType）

## 5. dispatch_agent Tool 实现

- [x] 5.1 创建 `src/agent/tools/dispatch.ts`：实现 `runSubAgent(type, task, context, masterSessionId, config)` 函数——创建子 session、用注册表找定义、运行子 AgentRuntime、提取摘要
- [x] 5.2 在 `dispatch.ts` 中实现 `executeDispatch(args, config)` tool handler：解析 agents 数组，Promise.all 并行执行所有子 Agent，合并结果
- [x] 5.3 在 `dispatch.ts` 中定义 `dispatchAgentToolDef`：tool description 中列出所有注册的子 Agent 类型及触发条件
- [x] 5.4 更新 `src/agent/tools/index.ts`：Master 模式下注册 `dispatch_agent` tool（子 Agent 的工具注册表不包含此 tool）

## 6. Agent Runtime 并行执行

- [x] 6.1 更新 `src/agent/runtime.ts`：`createAgentRuntime` 接受 `mode` 参数（"master" | "sub-agent"），master 模式注册 dispatch_agent
- [x] 6.2 将 `for (const tc of pendingToolCalls)` 改为 `Promise.all`，并行执行同一轮的所有 tool_call
- [x] 6.3 处理并行执行的 `tool_result` yield 顺序（按完成顺序 yield，不阻塞）

## 7. 集成验证

- [ ] 7.1 启动 gateway，验证 `agents.master` 配置生效，日志显示正确的 model + provider
- [ ] 7.2 发送需要浏览器操作的消息，验证 Master dispatch BrowserAgent、BrowserAgent 正确执行并返回摘要
- [ ] 7.3 验证 BrowserAgent 执行非 `agent-browser` 命令时被拦截
- [ ] 7.4 验证旧配置 `agent.model` 可以正常迁移兼容启动
