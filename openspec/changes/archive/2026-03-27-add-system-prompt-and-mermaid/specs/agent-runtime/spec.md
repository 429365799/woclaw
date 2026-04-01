## MODIFIED Requirements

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
