## ADDED Requirements

### Requirement: 子 Agent 注册表

系统 SHALL 维护一个可扩展的子 Agent 注册表，每个条目定义一种子 Agent 的行为规则。注册表在代码中静态定义，无需修改其他文件即可添加新类型。

#### Scenario: 查找已注册的 Agent 类型

- **WHEN** dispatch_agent 收到 `type: "browser"`
- **THEN** 系统在注册表中找到 BrowserAgent 定义
- **AND** 使用该定义的 systemPrompt、allowedCommands、agentConfigKey 创建子 Agent

#### Scenario: 请求未注册的 Agent 类型

- **WHEN** dispatch_agent 收到 `type: "unknown-type"`
- **THEN** 系统返回错误 `"Unknown sub-agent type: unknown-type"`
- **AND** 不创建任何 session

### Requirement: BrowserAgent

系统 SHALL 提供内置的 BrowserAgent，专门处理浏览器自动化操作，工具层面限制只能执行 `agent-browser` 系列命令。

#### Scenario: BrowserAgent 允许执行 agent-browser 命令

- **WHEN** BrowserAgent 调用 bash tool，命令为 `agent-browser open "https://example.com"`
- **THEN** 命令正常执行

#### Scenario: BrowserAgent 拒绝非浏览器命令

- **WHEN** BrowserAgent 调用 bash tool，命令为 `curl https://example.com`
- **THEN** bash tool 返回错误 `"Command not allowed: only agent-browser commands are permitted"`
- **AND** 命令不执行

#### Scenario: BrowserAgent 完成任务后输出摘要

- **WHEN** BrowserAgent 完成浏览器操作
- **THEN** Agent 输出以 `【摘要】` 开头的文本，包含操作结论和关键信息

### Requirement: bash 工具命令白名单

系统 SHALL 支持在创建 bash tool 时传入可选的命令白名单（前缀匹配），限制可执行的命令范围。

#### Scenario: 白名单为空（无限制）

- **WHEN** bash tool 创建时未传入 allowedCommands
- **THEN** 所有命令均可执行（与现有行为一致）

#### Scenario: 命令匹配白名单前缀

- **WHEN** bash tool 创建时传入 `allowedCommands: ["agent-browser", "echo"]`
- **AND** 执行命令 `agent-browser snapshot`
- **THEN** 命令正常执行

#### Scenario: 命令不匹配白名单

- **WHEN** bash tool 创建时传入 `allowedCommands: ["agent-browser"]`
- **AND** 执行命令 `rm -rf /tmp/test`
- **THEN** 返回错误 `"Command not allowed: only agent-browser commands are permitted"`
- **AND** 命令不执行
