## ADDED Requirements

### Requirement: Agent 主循环

系统 SHALL 实现 ReAct 风格的 Agent 循环：接收用户消息 → 构建 prompt → 调用 LLM → 执行工具（如有）→ 返回最终响应。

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

#### Scenario: 工具调用循环上限

- **WHEN** Agent 在一次对话轮次中工具调用超过 20 次
- **THEN** Agent 中止循环并返回错误提示

### Requirement: 流式输出

系统 SHALL 支持 LLM 响应的流式输出，将 token 逐步推送给调用方。

#### Scenario: 流式 token 输出

- **WHEN** LLM 生成响应
- **THEN** Agent 通过 AsyncIterable 逐步 yield 每个 text delta
- **AND** 调用方可实时接收到每个 delta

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

系统 SHALL 提供至少一个内置工具（bash），通过工具注册表管理。

#### Scenario: bash 工具执行

- **WHEN** LLM 返回 tool_call `{"name": "bash", "arguments": {"command": "ls -la"}}`
- **THEN** Agent 执行该 shell 命令
- **AND** 返回 stdout 和 stderr 作为工具结果

#### Scenario: bash 工具超时

- **WHEN** shell 命令执行超过 30 秒
- **THEN** Agent 终止该进程并返回超时错误

### Requirement: Prompt 构建

系统 SHALL 在每次 LLM 调用前构建完整的 prompt，包含系统指令、workspace 文件内容、skills、对话历史。

#### Scenario: 构建含 workspace 的 prompt

- **WHEN** Agent 准备调用 LLM
- **THEN** prompt 包含：系统基础指令 + AGENTS.md 内容 + SOUL.md 内容 + TOOLS.md 内容 + 已加载 skills + 对话历史 + 用户消息
