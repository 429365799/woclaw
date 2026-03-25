## MODIFIED Requirements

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

系统 SHALL 在每次 LLM 调用前构建完整的 prompt，包含系统指令、workspace 文件内容、skills、MCP server instructions、对话历史。

#### Scenario: 构建含 workspace 的 prompt

- **WHEN** Agent 准备调用 LLM
- **THEN** prompt 包含：系统基础指令 + AGENTS.md 内容 + SOUL.md 内容 + TOOLS.md 内容 + 已加载 skills + 对话历史 + 用户消息

#### Scenario: 构建含 MCP instructions 的 prompt

- **WHEN** Agent 准备调用 LLM 且有已连接的 MCP server 提供了 instructions
- **THEN** prompt 在 Tool Guidelines 段之后包含 MCP server instructions 段
- **AND** 每个 server 的 instructions 以 `### MCP Server: <name>` 为标题
