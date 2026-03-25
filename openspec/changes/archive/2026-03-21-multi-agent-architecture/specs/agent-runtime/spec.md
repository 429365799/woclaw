## MODIFIED Requirements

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

### Requirement: 内置工具

系统 SHALL 提供内置工具，通过工具注册表管理。工具注册表支持创建隔离的子集（仅包含指定工具及其约束），用于子 Agent。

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
