## 1. 基础设施：Token 估算与 Exchange Block

- [x] 1.1 创建 `src/agent/memory/tokens.ts`：实现 `estimateTokens(text: string): number` 函数（字符数 / 3.5），以及 `estimateMessageTokens(msg: ChatMessage): number`
- [x] 1.2 创建 `src/agent/memory/blocks.ts`：实现 `segmentIntoBlocks(history: ChatMessage[]): ExchangeBlock[]` 函数，将 history 按对话回合切分为 Exchange Block 数组
- [x] 1.3 定义 `ExchangeBlock` 类型：包含 `messages: ChatMessage[]`、`tokenEstimate: number`、`segmentIndex?: number`

## 2. 核心引擎：三级记忆管理器

- [x] 2.1 创建 `src/agent/memory/manager.ts`：实现 `MemoryManager` 类，持有 Tier 1/2/3 的状态和 token 预算配置
- [x] 2.2 实现 `MemoryManager.checkAndCompress(history, adapter)` 方法：检查 Tier 1 是否超预算，超预算时触发降级链
- [x] 2.3 实现 Tier 1 → Tier 2 降级逻辑：将最老的 Exchange Block 落盘 + 调用 LLM 生成结构化摘要（summary + tags + files）
- [x] 2.4 实现 Tier 2 → Tier 3 降级逻辑：调用 LLM 将摘要进一步极致压缩（保留 tags 和 files）
- [x] 2.5 实现 Tier 3 超预算淘汰：移除最老条目（原文仍在文件中，向量仍在向量库中）
- [x] 2.6 实现摘要失败的 fallback：取 assistant 回复前 200 字符作为截断摘要，tags 和 files 为空数组

## 3. 文件缓存：原文落盘与读取

- [x] 3.1 创建 `src/agent/memory/storage.ts`：实现 `writeSegment(sessionId, index, messages)` 和 `readSegment(sessionId, index)` 函数
- [x] 3.2 落盘路径为 `.woclaw/memory/{sessionId}/segment-{index}.json`，自动创建目录
- [x] 3.3 `readSegment` 返回 `ChatMessage[]` 或在 segment 不存在时返回 `null`

## 4. Embedding 与向量索引

- [x] 4.1 安装 VectorVault 依赖：`bun add vectorvault`
- [x] 4.2 创建 `src/agent/memory/embeddings.ts`：实现 `OllamaEmbedder` 类，封装 Ollama `/api/embed` 接口调用（模型: `qwen3-embedding:0.6b-q8_0`）
- [x] 4.3 实现 `generateEmbedding(text: string): Promise<number[]>` 方法，调用 Ollama 生成 1024 维向量
- [x] 4.4 实现 Ollama 不可达时的错误处理：返回 null 并记录警告，不阻断降级流程
- [x] 4.5 创建 `src/agent/memory/vector-store.ts`：封装 VectorVault，提供 `addSegment(sessionId, segmentIndex, text, metadata)` 和 `search(sessionId, query, topK)` 接口
- [x] 4.6 向量数据持久化到 `.woclaw/memory/{sessionId}/vectors/`

## 5. recall_memory 工具

- [x] 5.1 创建 `src/agent/memory/recall-tool.ts`：实现 recall_memory 工具的 definition 和 execute 函数
- [x] 5.2 工具参数为 `{ query: string, topK?: number }`，通过向量搜索匹配最相关的 segments，读取原文并返回
- [x] 5.3 工具描述说明用途：上下文中带有 `[记忆摘要]` 标记的内容是压缩过的历史对话，用自然语言描述想查找的内容即可回溯原文
- [x] 5.4 实现向量搜索不可用时的错误提示

## 6. Runtime 集成

- [x] 6.1 修改 `src/agent/runtime.ts`：在 tool loop 的 `buildMessages` 调用前集成 `MemoryManager.checkAndCompress`
- [x] 6.2 修改 `buildMessages` 函数：支持接收压缩后的三级消息结构，按 Tier3 摘要 → Tier2 摘要 → Tier1 原文的顺序组装，摘要前缀包含 `#tags`
- [x] 6.3 将 `recall_memory` 工具注册到 Master Agent 的 ToolRegistry 中
- [x] 6.4 将 `MemoryManager` 实例与 session 关联，通过 `RuntimeOptions` 传入 adapter 供摘要调用使用

## 7. 验证与类型检查

- [x] 7.1 运行 `bun run typecheck` 确保无类型错误
- [x] 7.2 手动测试：短对话场景不触发压缩，行为与之前一致
- [x] 7.3 E2E 集成测试（`e2e-runtime.test.ts`）：6 个场景覆盖 Runtime 全链路 — 短对话无压缩、多轮降级+落盘+embedding、recall_memory 路由回溯原文、工具注入、graceful degradation、消息组装顺序
