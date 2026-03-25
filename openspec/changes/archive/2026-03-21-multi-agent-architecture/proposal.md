## Why

单 Agent 模式下，多轮对话的上下文持续累积（规划思考 + 工具执行日志 + 搜索原始结果全混在一个 history 中），导致 context window 压力过大、LLM 注意力分散、循环重试难以遏制。需要引入 Master-SubAgent 分层架构：Master 只做规划与分配，子 Agent 独立执行并返回摘要，从结构上隔离关注点、控制 context 规模。

## What Changes

- **新增** `dispatch_agent` 工具：Master 通过此工具并行分发任务给多个子 Agent，等待所有结果后综合回复
- **新增** Sub-Agent 注册表：可扩展的子 Agent 定义机制，每种子 Agent 有独立的 system prompt、工具白名单和模型配置
- **新增** BrowserAgent：专门处理浏览器操作，工具层面限制只能调用 `agent-browser` 系列命令（通过 bash 白名单实现）
- **新增** 多 provider 路由：每个 agent 角色（master、子 Agent）可独立绑定不同的 model + provider
- **修改** `agent.model` 配置结构：由单一字符串扩展为按角色分配的 `agents` 配置块 **BREAKING**
- **修改** Agent 主循环：`pendingToolCalls` 改为并行执行（`Promise.all`），以支持 Master 一次性 dispatch 多个子 Agent
- **修改** Session：增加 `parentSessionId`、`agentType` 元数据，子 Agent session 保留供追溯

## Capabilities

### New Capabilities

- `multi-agent-dispatch`: Master Agent 分发任务给子 Agent、并行执行、收集摘要结果的能力
- `sub-agent-registry`: 可扩展的子 Agent 注册表，定义各角色的 system prompt、工具隔离规则和模型绑定

### Modified Capabilities

- `agent-runtime`: 主循环支持并行工具调用；新增工具调用隔离（子 Agent 的 bash tool 有命令白名单）
- `config-system`: `agents` 配置块替换 `agent.model`，支持按角色绑定 model + provider id；provider 按 id 路由

## Impact

- `src/agent/runtime.ts`：并行执行 pendingToolCalls
- `src/agent/tools/bash.ts`：新增可选命令白名单参数
- `src/agent/tools/dispatch.ts`（新文件）：dispatch_agent tool 实现
- `src/agent/sub-agents/`（新目录）：registry + browser agent 定义
- `src/config/schema.ts`：`agents` 配置块替换 `agent`
- `src/config/defaults.ts`：更新默认配置
- `src/cli/gateway.ts`：按 `agents.master` 读取 master agent 配置
