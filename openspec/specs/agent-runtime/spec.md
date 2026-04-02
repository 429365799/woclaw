## Requirements

### Requirement: Agent 主循环

系统 SHALL 实现 ReAct 风格的 Agent 循环：接收用户消息 → 构建 prompt → 调用 LLM → 执行工具（如有）→ 返回最终响应。同一轮次中多个工具调用 SHALL 并行执行（Promise.all）。当工具执行返回 AsyncGenerator 时，runtime SHALL 逐个 yield generator 产出的 chunk，并以 return value 作为 tool_result。在每轮 LLM 调用前，系统 SHALL 执行上下文压缩检查，确保发送给 LLM 的消息在 token 预算内。

#### Scenario: 简单对话（无工具调用）

- **WHEN** Agent 收到用户消息 "你好"
- **THEN** Agent 构建 prompt（包含系统提示 + 对话历史 + 用户消息）
- **AND** 调用 LLM 获取响应
- **AND** 流式输出响应文本

#### Scenario: 带工具调用的对话

- **WHEN** Agent 收到需要工具的消息（如 "列出当前目录文件"）
- **THEN** Agent 调用 LLM，LLM 返回 tool_call
- **AND** Agent 执行对应工具并获取结果
- **AND** 将工具结果追加到对话历史，再次调用 LLM
- **AND** 循环直到 LLM 返回最终文本响应

#### Scenario: 同一轮次多个工具调用并行执行

- **WHEN** LLM 在一次响应中返回多个 tool_call（如两个 dispatch_agent 调用）
- **THEN** Agent 同时执行所有工具调用（Promise.all）
- **AND** 等待所有结果后再进行下一轮 LLM 调用

#### Scenario: 处理 AsyncGenerator 工具结果

- **WHEN** 工具执行返回 AsyncGenerator（如 dispatch_agent）
- **THEN** runtime 通过手动 `.next()` 循环消费 generator
- **AND** 每个 yield 的 value 作为 RuntimeChunk yield 给上层
- **AND** generator done 时的 return value 作为 tool_result string

#### Scenario: 工具调用循环上限

- **WHEN** Agent 在一次对话轮次中工具调用超过 20 次
- **THEN** Agent 中止循环并返回错误提示

#### Scenario: 长任务中的上下文压缩

- **WHEN** tool loop 迭代过程中 Tier 1 的 token 估算超出预算
- **THEN** Agent 在下一次调用 LLM 前执行降级操作
- **AND** 被降级的 Exchange Block 原文落盘到文件
- **AND** 摘要替代原文进入上下文
- **AND** LLM 收到的消息保持在预算范围内

### Requirement: 流式输出

系统 SHALL 支持 LLM 响应的流式输出，将 token 逐步推送给调用方。

#### Scenario: 流式 token 输出

- **WHEN** LLM 生成响应
- **THEN** Agent 通过 AsyncIterable 逐步 yield 每个 text delta
- **AND** 调用方可实时接收到每个 delta

### Requirement: Token Usage 透传

系统 SHALL 从 LLM API 响应中捕获 token usage 信息，并通过 streaming 管线透传给调用方。

#### Scenario: OpenAI adapter 返回 usage

- **WHEN** 使用 OpenAI 风格 adapter 且请求启用了 `stream_options.include_usage`
- **THEN** adapter 从 SSE 流中解析 usage chunk
- **AND** yield `{ type: "usage", inputTokens, outputTokens }` chunk

#### Scenario: Anthropic adapter 返回 usage

- **WHEN** 使用 Anthropic 风格 adapter
- **THEN** adapter 从 `message_start` 事件收集 `input_tokens`，从 `message_delta` 事件收集 `output_tokens`
- **AND** yield `{ type: "usage", inputTokens, outputTokens }` chunk

#### Scenario: Runtime 透传 usage chunk

- **WHEN** ModelAdapter yield 了 usage chunk
- **THEN** AgentRuntime 将其作为 `RuntimeChunk` 原样 yield 给调用方

#### Scenario: WebSocket 协议转发 usage

- **WHEN** Router 收到 usage RuntimeChunk
- **THEN** 通过 WebSocket 发送 `chat.usage` 事件，params 包含 `{ sessionId, inputTokens, outputTokens }`

### Requirement: 模型适配器

系统 SHALL 通过 `ModelAdapter` 接口抽象 LLM 调用，MVP 实现 OpenAI 和 Anthropic 适配器。

#### Scenario: 使用 OpenAI 模型

- **WHEN** 配置 `agent.model` 为 `openai/gpt-4o`
- **THEN** Agent 使用 OpenAI API 进行调用
- **AND** 流式返回响应

#### Scenario: 使用 Anthropic 模型

- **WHEN** 配置 `agent.model` 为 `anthropic/claude-sonnet-4-20250514`
- **THEN** Agent 使用 Anthropic API 进行调用
- **AND** 流式返回响应

#### Scenario: 模型不存在

- **WHEN** 配置了不支持的模型标识符
- **THEN** Agent 启动时报错并列出支持的模型

### Requirement: 内置工具

系统 SHALL 通过 ToolProvider 聚合模式提供工具，支持内建工具和外部 MCP 工具两种来源。工具注册表通过聚合多个 ToolProvider 构建，支持异步初始化。子 Agent 的工具隔离不走 provider 聚合流程，仍直接构造受限 ToolRegistry。`ToolRegistry.execute` 的返回类型 SHALL 为 `Promise<string | AsyncGenerator<RuntimeChunk, string>>`，以支持 `dispatch_agent` 的流式结果。Master Agent 的工具注册表 SHALL 包含 `recall_memory` 工具用于回溯压缩记忆的原文。

#### Scenario: bash 工具执行

- **WHEN** LLM 返回 tool_call `{"name": "bash", "arguments": {"command": "ls -la"}}`
- **THEN** Agent 执行该 shell 命令
- **AND** 返回 stdout 和 stderr 作为工具结果（string）

#### Scenario: bash 工具超时

- **WHEN** shell 命令执行超过 30 秒
- **THEN** Agent 终止该进程并返回超时错误

#### Scenario: dispatch_agent 工具可用

- **WHEN** Master Agent 初始化
- **THEN** 工具注册表包含 `dispatch_agent` 工具
- **AND** 工具 description 中说明支持的子 Agent 类型及何时使用

#### Scenario: dispatch_agent 返回 AsyncGenerator

- **WHEN** LLM 调用 `dispatch_agent` 工具
- **THEN** `execute` 返回 `AsyncGenerator<RuntimeChunk, string>`
- **AND** runtime 检测到非 string 返回值后，逐个 yield generator 产出的 chunk
- **AND** 以 generator 的 return value 作为 tool_result 内容

#### Scenario: 子 Agent 工具隔离

- **WHEN** 创建 BrowserAgent 的工具注册表
- **THEN** 注册表只包含带白名单的 bash tool（仅允许 agent-browser 命令）
- **AND** 不包含 dispatch_agent 工具（子 Agent 不能再次 dispatch）

#### Scenario: MCP 工具与内建工具共存

- **WHEN** 配置了 MCP server 且连接成功
- **THEN** 工具注册表同时包含内建工具（bash、dispatch_agent、recall_memory）和 MCP 工具
- **AND** LLM 可在同一对话中调用任意来源的工具

#### Scenario: MCP 工具调用失败不影响内建工具

- **WHEN** MCP 工具调用返回错误
- **THEN** runtime 的现有失败计数机制处理该错误
- **AND** 后续 LLM 仍可正常调用内建工具

#### Scenario: recall_memory 工具注册

- **WHEN** Master Agent 初始化
- **THEN** 工具注册表包含 `recall_memory` 工具
- **AND** 工具描述说明用途：当上下文中有 `[记忆摘要]` 标记且需要精确细节时，用自然语言查询语义搜索历史原文

### Requirement: Prompt 构建

系统 SHALL 在每次 LLM 调用前构建完整的 prompt，包含系统指令、workspace 文件内容、skills、MCP server instructions、压缩记忆摘要、近期对话历史，以及当前渠道的客户端能力描述。当存在压缩记忆时，摘要消息 SHALL 插入在 system prompt 之后、近期原文之前。

#### Scenario: 构建含 workspace 的 prompt

- **WHEN** Agent 准备调用 LLM
- **THEN** prompt 包含：系统基础指令 + AGENTS.md 内容 + SOUL.md 内容 + TOOLS.md 内容 + 已加载 skills + 对话历史 + 用户消息

#### Scenario: 构建含 MCP instructions 的 prompt

- **WHEN** Agent 准备调用 LLM 且有已连接的 MCP server 提供了 instructions
- **THEN** prompt 在 Tool Guidelines 段之后包含 MCP server instructions 段
- **AND** 每个 server 的 instructions 以 `### MCP Server: <name>` 为标题

#### Scenario: 构建含 WebChat 渠道能力的 prompt

- **WHEN** Agent 准备调用 LLM
- **AND** Session 的 channel 字段为 `"webchat"`
- **THEN** prompt 末尾追加「客户端能力」段，声明支持 Markdown 和 Mermaid 图表渲染
- **AND** 引导 Agent 在需要绘制流程图、架构图等时优先使用 mermaid 语法

#### Scenario: 构建含 Telegram 渠道能力的 prompt

- **WHEN** Agent 准备调用 LLM
- **AND** Session 的 channel 字段为 `"telegram"`
- **THEN** prompt 末尾追加「客户端能力」段，声明仅支持纯文本和基础 Markdown
- **AND** 引导 Agent 避免使用 mermaid 语法

#### Scenario: 未知渠道不注入能力描述

- **WHEN** Agent 准备调用 LLM
- **AND** Session 的 channel 字段为空或未知值
- **THEN** prompt 不包含「客户端能力」段（保持现有行为）

#### Scenario: 构建含压缩记忆的 prompt

- **WHEN** Agent 准备调用 LLM 且存在 Tier 2 或 Tier 3 的压缩记忆
- **THEN** 压缩记忆摘要作为 `role: "user"` 消息插入在 system prompt 之后、Tier 1 原文之前
- **AND** 每条摘要消息带有 `[记忆摘要 · segment N]` 前缀标记
