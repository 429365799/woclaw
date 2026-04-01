## ADDED Requirements

### Requirement: Agent 主循环

系统 SHALL 实现 ReAct 风格的 Agent 循环：接收用户消息 → 构建 prompt → 调用 LLM → 执行工具（如有）→ 返回最终响应。同一轮次中多个工具调用 SHALL 并行执行（Promise.all）。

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

#### Scenario: 工具调用循环上限

- **WHEN** Agent 在一次对话轮次中工具调用超过 20 次
- **THEN** Agent 中止循环并返回错误提示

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

系统 SHALL 通过 ToolProvider 聚合模式提供工具，支持内建工具和外部 MCP 工具两种来源。工具注册表通过聚合多个 ToolProvider 构建，支持异步初始化。子 Agent 的工具隔离不走 provider 聚合流程，仍直接构造受限 ToolRegistry。

#### Scenario: bash 工具执行

- **WHEN** LLM 返回 tool_call `{"name": "bash", "arguments": {"command": "ls -la"}}`
- **THEN** Agent 执行该 shell 命令
- **AND** 返回 stdout 和 stderr 作为工具结果

#### Scenario: bash 工具超时

- **WHEN** shell 命令执行超过 30 秒
- **THEN** Agent 终止该进程并返回超时错误

#### Scenario: dispatch_agent 工具可用

- **WHEN** Master Agent 初始化
- **THEN** 工具注册表包含 `dispatch_agent` 工具
- **AND** 工具 description 中说明支持的子 Agent 类型及何时使用

#### Scenario: 子 Agent 工具隔离

- **WHEN** 创建 BrowserAgent 的工具注册表
- **THEN** 注册表只包含带白名单的 bash tool（仅允许 agent-browser 命令）
- **AND** 不包含 dispatch_agent 工具（子 Agent 不能再次 dispatch）

#### Scenario: MCP 工具与内建工具共存

- **WHEN** 配置了 MCP server 且连接成功
- **THEN** 工具注册表同时包含内建工具（bash、dispatch_agent）和 MCP 工具
- **AND** LLM 可在同一对话中调用任意来源的工具

#### Scenario: MCP 工具调用失败不影响内建工具

- **WHEN** MCP 工具调用返回错误
- **THEN** runtime 的现有失败计数机制处理该错误
- **AND** 后续 LLM 仍可正常调用内建工具

### Requirement: Prompt 构建

系统 SHALL 在每次 LLM 调用前构建完整的 prompt，包含系统指令、workspace 文件内容、skills、MCP server instructions、对话历史，以及当前渠道的客户端能力描述。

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
