## ADDED Requirements

### Requirement: Exchange Block 分段

系统 SHALL 将 `session.history` 中的消息分组为 Exchange Block 序列。一个 Exchange Block 包含一次完整的对话回合：可选的 `user` 消息、`assistant` 消息（可能带 `toolCalls`）、对应的所有 `tool` result 消息、以及后续的纯文本 `assistant` 回复。Exchange Block 是上下文压缩的最小原子单位。

#### Scenario: 简单对话分段

- **WHEN** session history 包含 `[user, assistant]` 两条消息
- **THEN** 系统将其识别为一个 Exchange Block

#### Scenario: 带 tool call 的分段

- **WHEN** session history 包含 `[user, assistant+toolCalls, tool, tool, assistant]`
- **THEN** 系统将其识别为一个 Exchange Block（包含完整的 tool_call/tool_result 对）

#### Scenario: 多轮对话分段

- **WHEN** session history 包含多轮对话（user→assistant→user→assistant+tools→tool→assistant）
- **THEN** 系统将其分为多个 Exchange Block，每个 block 的消息对称性完整

### Requirement: Token 预算估算

系统 SHALL 提供 token 估算函数，基于字符数估算消息的 token 数（1 token ≈ 3.5 字符）。系统 SHALL 能估算单条消息和 Exchange Block 的 token 数。

#### Scenario: 估算单条消息

- **WHEN** 输入一条 content 为 "Hello world"（11 字符）的消息
- **THEN** 估算结果约为 3-4 tokens

#### Scenario: 估算 Exchange Block

- **WHEN** 输入一个包含 user 消息、assistant+toolCalls、tool result 的 Exchange Block
- **THEN** 估算结果为所有消息内容和 tool call arguments 的 token 数之和

### Requirement: 三级记忆降级

系统 SHALL 在每次 `buildMessages` 前执行降级检查。当 Tier 1（近期记忆原文）的估算 token 数超出 `tier1Budget` 时，系统 SHALL 将最老的 Exchange Block 从 Tier 1 降级到 Tier 2。当 Tier 2 超出 `tier2Budget` 时，将最老的条目降级到 Tier 3。当 Tier 3 超出 `tier3Budget` 时，最老的条目从上下文中移除。

#### Scenario: Tier 1 超预算触发降级到 Tier 2

- **WHEN** Tier 1 的 Exchange Blocks 估算 token 总数超过 `tier1Budget`（默认 40000）
- **THEN** 系统将最老的 Exchange Block 原文落盘到 `.woclaw/memory/{sessionId}/segment-{index}.json`
- **AND** 调用 LLM 生成该 Block 的段落级摘要
- **AND** 将摘要作为 Tier 2 条目存储

#### Scenario: Tier 2 超预算触发降级到 Tier 3

- **WHEN** Tier 2 的摘要条目估算 token 总数超过 `tier2Budget`（默认 8000）
- **THEN** 系统调用 LLM 将最老的 Tier 2 摘要进一步压缩为一两句话
- **AND** 将压缩结果作为 Tier 3 条目存储

#### Scenario: Tier 3 超预算淘汰

- **WHEN** Tier 3 的条目估算 token 总数超过 `tier3Budget`（默认 3000）
- **THEN** 系统移除最老的 Tier 3 条目（不再出现在上下文中）
- **AND** 原文仍保留在文件系统中可通过 recall 访问

#### Scenario: 短对话无压缩开销

- **WHEN** Tier 1 的估算 token 数未超过 `tier1Budget`
- **THEN** 系统不执行任何降级操作
- **AND** 所有消息以原文形式发送给 LLM（行为与压缩前完全一致）

### Requirement: LLM 摘要生成

系统 SHALL 使用与主对话相同的 ModelAdapter 调用 LLM 生成结构化摘要。摘要调用使用固定的 prompt 模板，要求返回 summary（段落级摘要）、tags（语义标签数组）和 files（涉及的文件路径数组）三个字段。摘要调用 SHALL 不记入 session history。

#### Scenario: Tier 1 → Tier 2 摘要生成

- **WHEN** 一个 Exchange Block 从 Tier 1 降级到 Tier 2
- **THEN** 系统以固定模板 + Block 原文作为 prompt 调用 LLM
- **AND** LLM 返回结构化结果：`{ summary, tags, files }`
- **AND** summary 保留关键操作、工具结果要点、决策
- **AND** tags 为语义标签数组（如 `["session", "CRUD", "TypeScript"]`）
- **AND** files 为涉及的文件路径数组（如 `["src/gateway/session.ts"]`）
- **AND** 摘要不写入 session.history

#### Scenario: Tier 2 → Tier 3 极致压缩

- **WHEN** 一个 Tier 2 摘要条目降级到 Tier 3
- **THEN** 系统以固定模板 + Tier 2 摘要文本调用 LLM
- **AND** LLM 返回一两句话的极致压缩版本（tags 和 files 保持不变）

#### Scenario: 摘要生成失败的 fallback

- **WHEN** LLM 摘要调用失败（网络错误、超时等）
- **THEN** 系统 fallback 到启发式截断：取 Block 中 assistant 回复内容的前 200 字符作为 summary，tags 和 files 为空数组
- **AND** 降级流程正常继续

### Requirement: Embedding 生成与向量索引

系统 SHALL 在 Exchange Block 降级时对摘要文本生成 embedding 向量，并存入向量数据库以支持语义搜索。Embedding 通过 OpenAI-compatible `POST /v1/embeddings` 生成（兼容 LM Studio、Ollama、OpenAI 等）。`woclaw.json` 的 `embedding` 段 SHALL 仅包含 `provider`（可选，对应 `providers[].id`）、`model`、`dimensions`；HTTP 根地址与 apiKey SHALL 与 `providers` 中对应条目合并解析（与 `agents.*.provider` 语义一致）。向量数据库使用 VectorVault，持久化到 `.woclaw/memory/{sessionId}/vectors/`。

#### Scenario: 降级时生成 embedding

- **WHEN** 一个 Exchange Block 从 Tier 1 降级到 Tier 2 且摘要生成成功
- **THEN** 系统将摘要文本通过配置的 embedding provider 的 `/v1/embeddings` 接口生成 embedding 向量
- **AND** 将向量连同 metadata `{ segmentIndex, tags, files, tier }` 存入 VectorVault
- **AND** 持久化向量数据到磁盘

#### Scenario: Tier 2 → Tier 3 降级时更新向量 metadata

- **WHEN** 一个 Tier 2 条目降级到 Tier 3
- **THEN** 系统用新的极致压缩摘要重新生成 embedding
- **AND** 更新向量库中对应 segmentIndex 的向量和 metadata（tier 字段更新为 3）

#### Scenario: Embedding 服务不可用的 fallback

- **WHEN** embedding provider 不可达或请求失败
- **THEN** 系统跳过向量索引步骤（不生成 embedding，不写入向量库）
- **AND** 摘要仍正常存储，降级流程正常继续
- **AND** recall_memory 工具在无向量索引时返回错误提示

#### Scenario: 未配置 embedding 时禁用向量搜索

- **WHEN** `woclaw.json` 中未配置 `embedding` 段
- **THEN** 系统不尝试生成 embedding，降级流程中跳过向量索引
- **AND** recall_memory 工具返回提示信息说明 embedding 未配置

### Requirement: 原文落盘

系统 SHALL 在 Exchange Block 从 Tier 1 降级时将原文保存到文件系统。文件路径为 `.woclaw/memory/{sessionId}/segment-{index}.json`，内容为 JSON 数组格式的原始 `ChatMessage` 对象。文件写入后不可变。

#### Scenario: 成功落盘

- **WHEN** Exchange Block 从 Tier 1 降级到 Tier 2
- **THEN** 系统将该 Block 的所有原始 ChatMessage 序列化为 JSON 写入 `segment-{index}.json`
- **AND** 文件内容为 `ChatMessage[]` 格式

#### Scenario: 落盘目录自动创建

- **WHEN** session 首次触发降级
- **THEN** 系统自动创建 `.woclaw/memory/{sessionId}/` 目录

### Requirement: recall_memory 工具

系统 SHALL 注册 `recall_memory` 工具，允许 LLM 通过自然语言查询从向量数据库中语义搜索最相关的历史 segments，并返回原始对话内容。工具返回的内容作为普通 tool result 进入当前轮次的上下文，不做特殊持久化处理。

#### Scenario: 语义搜索成功回溯

- **WHEN** LLM 调用 `recall_memory({ query: "appendHistory 函数的签名和参数" })`
- **THEN** 系统将 query 通过配置的 embedding provider 生成 embedding
- **AND** 在 VectorVault 中搜索 top-K（默认 K=3）最相似的 segments
- **AND** 读取匹配 segments 的原文文件
- **AND** 返回原始对话内容作为 tool result，按相似度排序

#### Scenario: 指定 topK 数量

- **WHEN** LLM 调用 `recall_memory({ query: "数据库选型讨论", topK: 1 })`
- **THEN** 系统只返回最相似的 1 个 segment 的原文

#### Scenario: 无匹配结果

- **WHEN** LLM 调用 `recall_memory` 但向量库为空（尚未触发过降级）
- **THEN** 系统返回提示信息 "尚无压缩记忆可供搜索"

#### Scenario: 向量搜索不可用的 fallback

- **WHEN** LLM 调用 `recall_memory` 但 embedding 服务不可达或向量库未初始化
- **THEN** 系统返回错误信息说明向量搜索当前不可用

#### Scenario: 工具描述引导 LLM 使用

- **WHEN** 注册 recall_memory 工具
- **THEN** 工具描述 SHALL 说明：上下文中带有 `[记忆摘要]` 标记的内容是压缩过的历史对话，当需要精确回忆细节时，用自然语言描述想查找的内容即可

### Requirement: 压缩后的上下文组装

系统 SHALL 在 `buildMessages` 中将三级记忆按时间顺序组装：system prompt → Tier 3 摘要消息 → Tier 2 摘要消息 → Tier 1 原文消息。摘要消息 SHALL 使用 `role: "user"` 并带有 `[记忆摘要 · #tag1 #tag2 · segment {index}]` 前缀标记，其中 tags 来自摘要的结构化标签。

#### Scenario: 混合三级记忆的消息组装

- **WHEN** 存在 Tier 3 条目（segment 0-1）、Tier 2 条目（segment 2-3）和 Tier 1 原文（segment 4-当前）
- **THEN** buildMessages 输出为：`[system, user(tier3-summary-0), user(tier3-summary-1), user(tier2-summary-2), user(tier2-summary-3), ...tier1-原文消息...]`
- **AND** 每条摘要消息前缀包含语义标签，如 `[记忆摘要 · #session #CRUD · segment 2]`

#### Scenario: 无压缩时的消息组装

- **WHEN** 所有消息都在 Tier 1（未触发过降级）
- **THEN** buildMessages 输出与压缩前完全一致：`[system, ...history原文]`

---

## E2E Acceptance Scenarios

> 以下场景验证从 Runtime 入口到 memory 全链路的端到端行为。
> 每个场景对应 `e2e-runtime.test.ts` 中同名 test case。

### E2E-SC-01: 短对话不触发压缩

- **GIVEN** 一个新 session，Tier 1 预算为默认值（40000 tokens）
- **WHEN** 用户发送一条短消息并由 Runtime 处理
- **THEN** 不产生任何 segment 文件（磁盘无写入）
- **AND** embedding API 不被调用
- **AND** LLM 收到的 messages 中，user 消息与原始 history 完全一致（无摘要标记）

### E2E-SC-02: 多轮对话触发 Tier1→Tier2 降级

- **GIVEN** Tier 1 预算极低（~60 tokens），配置了 embedding provider
- **WHEN** 连续进行 5 轮对话（每轮 user 消息约 80 字符 + assistant 回复）
- **THEN** 最早的 Exchange Block 原文被写入 `segment-0.json`
- **AND** segment 文件内容为完整的 `ChatMessage[]`，第一条 role 为 `user`
- **AND** embedding API 被调用至少 1 次
- **AND** LLM 在最后一轮收到的 messages 中包含 `[记忆摘要` 标记的 user 消息
- **AND** 摘要消息中包含 `#e2e` 等结构化标签

### E2E-SC-03: recall_memory 通过 Runtime 正确路由并返回原文

- **GIVEN** Tier 1 预算极低，embedding 已配置
- **AND** 第一轮用户消息包含唯一标记 `UNIQUE-{uuid}`
- **WHEN** 经过多轮对话后该消息被压缩降级
- **AND** LLM 在后续轮次调用 `recall_memory({ query: "UNIQUE-{uuid}" })`
- **THEN** Runtime 执行 recall_memory 工具
- **AND** tool result 中包含唯一标记原文
- **AND** tool result 中包含 `segment 0` 标识

### E2E-SC-04: recall_memory 工具注入到 LLM 请求

- **GIVEN** Runtime 以 master 模式启动，memory 启用
- **WHEN** 处理第一轮用户消息
- **THEN** 发送给 LLM 的 tools 列表中包含 `recall_memory` 的定义
- **AND** 定义中 parameters 包含 `query`（required）和 `topK`（optional）

### E2E-SC-05: embedding 未配置时的 graceful degradation

- **GIVEN** 未配置 embedding provider，Tier 1 预算极低
- **WHEN** 多轮对话触发压缩降级
- **THEN** segment 文件正常落盘（降级不受 embedding 影响）
- **AND** embedding API 不被调用
- **WHEN** LLM 调用 `recall_memory`
- **THEN** 返回提示信息包含 "未配置 embedding provider"

### E2E-SC-06: 压缩后消息组装顺序正确

- **GIVEN** Tier 1 预算极低，经过多轮对话触发降级
- **WHEN** Runtime 构建发送给 LLM 的 messages
- **THEN** 消息顺序为：`system prompt → 记忆摘要（按 segment 递增） → Tier 1 原文`
- **AND** 所有摘要消息出现在原文消息之前
