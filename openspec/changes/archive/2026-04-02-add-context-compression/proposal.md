## Why

当前 Agent Runtime 的 `session.history` 是一个只增不减的消息数组，每次 LLM 调用都会将全量历史发送给模型。在长 agent 任务中（多轮 tool call 循环），上下文会快速膨胀——特别是 tool 结果（文件内容、搜索结果、命令输出）往往是最大的 token 消耗来源。这导致长任务容易触及 context window 上限，且造成不必要的 token 成本。

## What Changes

- 引入三级记忆缓存机制，按"新鲜度"对历史消息分层管理：
  - **Tier 1（近期记忆）**：最近的 exchange blocks 保留原文在上下文中
  - **Tier 2（中期记忆）**：较早的 blocks 由 LLM 生成摘要替代原文，原文落盘到文件
  - **Tier 3（长期记忆）**：更早的 blocks 极致压缩为关键事实，原文落盘到文件
- 引入 token 预算驱动的触发机制，当 Tier 1 超出预算时自动触发降级
- 引入 `recall_memory` 工具，允许 LLM 按需从落盘文件中回溯原始对话详情
- 引入 Exchange Block 概念作为压缩的最小原子单位，确保 tool_call/tool_result 消息对的完整性
- 使用 LLM 调用进行摘要生成（Tier1→Tier2 和 Tier2→Tier3）

## Capabilities

### New Capabilities
- `context-compression`: 三级记忆缓存引擎——token 计数、exchange block 分段、阈值触发降级、LLM 摘要生成、原文落盘与回溯

### Modified Capabilities
- `agent-runtime`: 主循环集成 context compression，在每次 `buildMessages` 前执行压缩检查；注册 `recall_memory` 工具

## Impact

- `src/agent/runtime.ts`：主循环集成压缩逻辑，`buildMessages` 需要处理三层混合消息
- `src/gateway/session.ts`：Session 数据结构扩展，增加分段元数据和压缩状态
- 新增 `src/agent/memory/` 模块：压缩引擎、token 计数、文件缓存、recall 工具
- 新增 `.woclaw/memory/<sessionId>/` 目录存储落盘原文
- 额外 LLM 调用开销：摘要生成会消耗少量 token，但远小于每轮发送全量历史的成本节约
