## Context

当前 `session.history` 是一个只增不减的 `ChatMessage[]` 数组。每次 tool loop 迭代都通过 `buildMessages()` 将全量历史发送给 LLM。在长 agent 任务中（多轮 tool call），上下文线性膨胀，而 tool 结果（文件内容、搜索结果、命令输出）通常是最大的 token 消耗来源。

现有约束：
- OpenAI/Anthropic API 要求 `assistant` 的 `tool_calls` 必须紧跟对应的 `tool` result 消息，不能单独删除一半
- `thinking` chunks 已排除在 history 之外（唯一的现有瘦身）
- System prompt 每轮重建，不写入 history
- Session 存储在内存 Map 中，无持久化

## Goals / Non-Goals

**Goals:**

- 在长 agent 任务中将上下文 token 消耗控制在可配置的预算内
- 通过三级记忆缓存（近期原文 / 中期摘要 / 长期极致压缩）实现渐进式上下文压缩
- 原文落盘到文件系统，支持通过 `recall_memory` 工具按需回溯
- Token 预算驱动的自动降级，无需人工干预
- 对短对话零开销——只有超出预算时才触发压缩

**Non-Goals:**

- 跨 session 的记忆共享（后续迭代）
- System prompt 的压缩或优化
- Session 持久化到数据库（独立关注点）

## Decisions

### Decision 1: Exchange Block 作为压缩原子单位

**选择**: 定义 Exchange Block 为一次完整的"对话回合"，包含：
1. 可选的 `user` 消息
2. `assistant` 消息（可能带 `toolCalls`）
3. 对应的所有 `tool` result 消息
4. 后续的纯文本 `assistant` 回复（如有）

**理由**: OpenAI/Anthropic API 要求 tool_call/tool_result 成对出现。以单条消息为粒度压缩会破坏这个约束。Exchange Block 保证压缩后消息结构仍然合法。

**替代方案**: 逐条消息压缩 — 需要复杂的成对追踪逻辑且容易出错，放弃。

### Decision 2: Token 预算驱动的降级策略

**选择**: 为 Tier 1（近期）设定 token 预算上限。在每次 `buildMessages` 调用前检查 Tier 1 的估算 token 数，超出时将最老的 block 降级到 Tier 2。Tier 2 同理降级到 Tier 3。

**预算配置**:
- `tier1Budget`: 近期记忆 token 上限（默认 40000）
- `tier2Budget`: 中期记忆 token 上限（默认 8000）
- `tier3Budget`: 长期记忆 token 上限（默认 3000）

当 Tier 3 超预算时，最老的条目从上下文中移除（原文仍在文件中）。

**理由**: token 预算比固定轮次更灵活——短消息的回合可以保留更多，长 tool 输出的回合会更快降级。

**替代方案**: 固定滑动窗口（保留最近 N 条） — 不区分消息大小，可能浪费或不足，放弃。

### Decision 3: LLM 调用做摘要

**选择**: 降级时调用 LLM 生成摘要。Tier1→Tier2 生成段落级摘要（保留关键操作和结果），Tier2→Tier3 进一步压缩为一两句话的关键事实。

**摘要调用策略**:
- 使用与主对话相同的 model adapter（复用配置）
- 摘要 prompt 为固定模板 + 待压缩的原文
- 摘要调用不记入 session history
- 如果摘要调用失败，fallback 到启发式截断（取 assistant 回复的前 200 字符）

**理由**: LLM 摘要质量远高于启发式截断，能保留语义和因果关系。成本上，单次摘要调用远小于每轮发送全量历史的累积成本。

**替代方案**: 
- 启发式截断 — 质量差，丢失语义，仅作为 fallback
- 专用小模型 — 增加部署复杂度，当前阶段不值得

### Decision 4: 原文落盘格式与路径

**选择**: 
- 路径: `.woclaw/memory/{sessionId}/segment-{index}.json`
- 格式: JSON 数组，每个元素是原始 `ChatMessage` 对象
- 每个 segment 文件对应一个或多个被降级的 Exchange Block
- segment 文件写入后不可变（append-only archive）

**理由**: JSON 格式直接兼容现有 `ChatMessage` 类型，读取时无需转换。按 segment 索引分文件便于 `recall_memory` 按段查询。

### Decision 5: recall_memory 工具设计 — 基于向量语义搜索

**选择**: 注册 `recall_memory` 工具，参数为 `{ query: string, topK?: number }`。LLM 用自然语言描述想回忆的内容，系统通过向量相似度搜索匹配最相关的 segments，返回原文。

工作流程：
1. 降级时：对摘要文本生成 embedding，连同 metadata（segmentIndex, tags, files）存入向量库
2. 查询时：将 query 生成 embedding → 向量搜索 top-K → 读取匹配 segments 的原文 → 返回给 LLM
3. 返回值作为普通 tool result 进入当前轮上下文，不做特殊持久化

**理由**: 基于 segment index 的 recall 要求 LLM 从压缩摘要中猜测正确的索引，摘要越压缩命中率越低。语义搜索让 LLM 用自然语言查询（如"appendHistory 函数的签名"），命中率远高于猜索引。

**替代方案**: 按 segment index 直接查询 — 简单但命中率差，摘要丢失检索线索后 LLM 无法定位正确段落，放弃。

### Decision 5a: Embedding 接口 — OpenAI-compatible `/v1/embeddings` + 配置驱动

**选择**: 通过 OpenAI-compatible 的 `POST /v1/embeddings` 接口生成 embedding。不绑定任何特定运行时。与对话模型一致：`providers[]` 集中定义 baseUrl、apiKey、style；`embedding` 段只写 `provider`（可选 id）、`model`、`dimensions`，运行时与 `agents.*.provider` 同样通过 `resolveProviderById` 合并。

```json
{
  "providers": [
    { "id": "lmstudio", "baseUrl": "http://127.0.0.1:1234", "apiKey": "lm-studio", "style": "openai" }
  ],
  "embedding": {
    "provider": "lmstudio",
    "model": "text-embedding-qwen3-embedding-0.6b",
    "dimensions": 1024
  }
}
```

**理由**:
- `/v1/embeddings` 是 de facto 标准，LM Studio、Ollama (`/v1/embeddings` 兼容路由)、OpenAI、各种代理均支持
- 提供方信息只维护一份（`providers`），避免 embedding 与 chat 重复配置 baseUrl/apiKey
- 本地模型（如 Qwen3-Embedding-0.6B Q8）与 API 模型（如 text-embedding-3-small）均可作为后端
- 未配置 `embedding` 段时优雅降级：跳过向量索引，recall_memory 返回提示

**替代方案**: 
- 硬编码 Ollama `/api/embed` — 绑定特定运行时，换 LM Studio 等就得改代码，放弃
- 多 adapter 抽象 — 过度设计，OpenAI-compatible 接口已覆盖所有主流场景，放弃

### Decision 5b: 向量存储 — VectorVault

**选择**: 使用 VectorVault 作为向量数据库。纯 TypeScript 实现，Bun 原生兼容，支持本地文件持久化和 metadata filtering。

**配置**:
- 本地模式，持久化到 `.woclaw/memory/{sessionId}/vectors/`
- 每个 segment 的 embedding 附带 metadata: `{ segmentIndex, tags, files, tier }`
- 搜索时返回 top-K (默认 K=3) 最相似的 segments

**理由**: 纯 TypeScript + 零原生依赖 = 完美适配 Bun 环境。支持 metadata filter 便于后续增强（如按 tier、按文件过滤）。sub-3ms 搜索延迟可忽略。

**替代方案**: 
- VectoriaDB — 功能类似但社区更小
- altor-vec (WASM) — 偏底层，需要更多粘合代码

### Decision 6: 压缩后的消息在上下文中的表示

**选择**: 压缩后的摘要作为 `role: "user"` 消息注入到上下文中，格式为：

```
[记忆摘要 · #tag1 #tag2 · segment {index}]
{summary text}
```

Tier 2 和 Tier 3 的摘要消息放在 history 最前面（system prompt 之后、Tier 1 原文之前），按时间顺序排列。

**理由**: 
- `user` role 比 `system` role 的注意力权重更高
- 结构化标记 `[记忆摘要 · #tags · segment N]` 让 LLM 知道这是压缩记忆；tags 提供额外的语义线索
- 放在前面符合时间线：旧的记忆在前，新的对话在后
- LLM 不需要手动指定 segment index，使用 `recall_memory({ query: "..." })` 即可语义搜索

### Decision 7: Token 计数策略

**选择**: 使用字符数估算（1 token ≈ 3.5 字符 for 中英混合），不引入 tiktoken 依赖。

**理由**: 精确 token 计数需要引入 tiktoken（Python）或 js-tiktoken（增加依赖），而估算对于预算控制足够准确。预算本身就有 buffer，不需要精确到个位。

**替代方案**: 使用 usage chunk 返回的实际 token 数来动态校准 — 可以作为增强，但 MVP 不需要。

## Risks / Trade-offs

**[摘要质量不稳定]** → 使用固定的摘要 prompt 模板，要求包含操作、结果、决策三要素；摘要失败时 fallback 到截断

**[摘要调用增加延迟]** → 降级仅在 Tier 1 超预算时触发（不是每轮），且摘要调用与主对话串行但在 tool loop 间隙执行，用户感知的延迟增量有限

**[recall_memory 返回大量原文可能再次膨胀上下文]** → recall 结果作为普通 tool result 进入 history，下一轮压缩时会被正常处理；但要在工具描述中提醒 LLM 节制使用

**[Embedding 服务不可用]** → recall_memory 工具在 embedding provider 不可达时返回 fallback 错误信息，不影响主对话流程；降级流程中 embedding 生成失败时跳过向量索引（摘要仍正常工作，只是 recall 检索退化为无法使用）

**[字符估算 token 数不精确]** → 预算设置留有 buffer；后续可接入 usage chunk 做动态校准

**[并发 session 的文件冲突]** → 每个 session 有独立的 memory 目录（以 sessionId 为子目录），无冲突风险
