## ADDED Requirements

### Requirement: 配置文件读写

系统 SHALL 使用 `~/.woclaw/woclaw.json` 作为用户配置文件，支持 JSON 格式读写。配置 schema 使用 `agents` 块（替换原 `agent`）定义各角色的模型和 provider 绑定，`mcpServers` 块声明 MCP server 连接。

#### Scenario: 读取已有配置（新结构）

- **WHEN** 配置文件包含 `{"agents": {"master": {"model": "claude-3-7-sonnet-20250219", "provider": "anthropic"}}}`
- **THEN** `config.agents.master.model` 返回 `"claude-3-7-sonnet-20250219"`
- **AND** `config.agents.master.provider` 返回 `"anthropic"`

#### Scenario: 旧配置兼容迁移

- **WHEN** 配置文件包含旧结构 `{"agent": {"model": "gpt-4o"}}` 且不含 `agents`
- **THEN** 系统自动将其映射为 `agents.default.model = "gpt-4o"`
- **AND** 系统正常启动，不报错

#### Scenario: 配置文件不存在

- **WHEN** `~/.woclaw/woclaw.json` 不存在
- **THEN** 系统使用默认配置值（`agents.master` 使用默认模型和 provider）
- **AND** 不自动创建空配置文件

#### Scenario: 写入配置

- **WHEN** 调用 `config.set("agents.master.model", "claude-3-7-sonnet-20250219")`
- **THEN** 系统将值写入 `~/.woclaw/woclaw.json`
- **AND** 如果文件或目录不存在，自动创建

### Requirement: 多 Provider 路由

系统 SHALL 支持通过 provider id 为不同 agent 角色指定不同的 LLM provider，`providers` 数组中每个条目 SHALL 有唯一 id。

#### Scenario: 按 id 查找 provider

- **WHEN** `agents.master.provider` 为 `"anthropic"`
- **AND** `providers` 数组中存在 `{"id": "anthropic", ...}`
- **THEN** Master Agent 使用该 provider 配置

#### Scenario: provider id 不存在时 fallback

- **WHEN** `agents.browser.provider` 为 `"nonexistent"`
- **AND** `providers` 数组中无该 id
- **THEN** 系统 fallback 使用 `providers[0]`
- **AND** 打印警告日志

#### Scenario: 未指定 provider 时使用第一个

- **WHEN** `agents.default` 未设置 `provider` 字段
- **THEN** 系统使用 `providers[0]` 作为该角色的 provider

### Requirement: 配置分层合并

系统 SHALL 按优先级合并三层配置：默认值 < 用户配置文件 < CLI 参数。

#### Scenario: 默认值被用户配置覆盖

- **WHEN** 默认端口为 10045 且用户配置 `{"gateway": {"port": 3000}}`
- **THEN** 最终配置的 `gateway.port` 为 3000

#### Scenario: CLI 参数优先级最高

- **WHEN** 用户配置 `gateway.port` 为 3000 且 CLI 传入 `--port 8080`
- **THEN** 最终配置的 `gateway.port` 为 8080

### Requirement: 配置 Schema 校验

系统 SHALL 使用 zod 定义配置 schema，在加载时校验配置合法性。`mcpServers` 为可选字段，支持 stdio 和 http 两种传输类型。

#### Scenario: 合法配置

- **WHEN** 配置文件包含符合 schema 的值
- **THEN** 配置正常加载

#### Scenario: 非法配置值

- **WHEN** 配置文件包含非法值（如 `{"gateway": {"port": "abc"}}`）
- **THEN** 系统输出校验错误信息并使用默认值

#### Scenario: 配置 stdio 类型 MCP server

- **WHEN** 配置文件包含 `{"mcpServers": {"filesystem": {"transport": "stdio", "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]}}}`
- **THEN** schema 校验通过
- **AND** `config.mcpServers.filesystem` 包含 transport、command、args 字段

#### Scenario: 配置 http 类型 MCP server

- **WHEN** 配置文件包含 `{"mcpServers": {"remote": {"transport": "http", "url": "http://localhost:3000/mcp"}}}`
- **THEN** schema 校验通过
- **AND** `config.mcpServers.remote` 包含 transport、url 字段

#### Scenario: mcpServers 可选

- **WHEN** 配置文件不包含 `mcpServers` 字段
- **THEN** `config.mcpServers` 默认为空对象 `{}`
- **AND** 系统正常启动

#### Scenario: 非法 MCP transport 类型

- **WHEN** 配置文件包含 `{"mcpServers": {"bad": {"transport": "grpc"}}}`
- **THEN** schema 校验失败并输出错误信息

#### Scenario: stdio 类型缺少 command 字段

- **WHEN** 配置文件包含 `{"mcpServers": {"bad": {"transport": "stdio"}}}`
- **THEN** schema 校验失败，提示缺少 command 字段

#### Scenario: MCP server 可配置环境变量

- **WHEN** 配置文件包含 `{"mcpServers": {"db": {"transport": "stdio", "command": "mcp-server-postgres", "env": {"DATABASE_URL": "postgres://..."}}}}`
- **THEN** 启动该 MCP server 进程时使用配置的环境变量

### Requirement: channels 配置段

系统 SHALL 在配置中支持顶层 `channels` 段，按渠道名声明各渠道的配置参数。

#### Scenario: 配置 webchat 渠道

- **WHEN** 配置文件包含 `{"channels": {"webchat": {"enabled": true}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.webchat.enabled` 返回 `true`

#### Scenario: 配置 telegram 渠道

- **WHEN** 配置文件包含 `{"channels": {"telegram": {"enabled": true, "botToken": "env:TELEGRAM_BOT_TOKEN"}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.telegram.botToken` 返回 `"env:TELEGRAM_BOT_TOKEN"`

#### Scenario: channels 段省略时默认值

- **WHEN** 配置文件不包含 `channels` 段
- **THEN** 系统默认 webchat 已启用、telegram 未启用
- **AND** 行为与变更前完全一致

#### Scenario: 显式禁用某渠道

- **WHEN** 配置 `{"channels": {"webchat": {"enabled": false}}}`
- **THEN** Gateway 启动时不启动 WebChat Channel

#### Scenario: telegram 配置 allowedUserIds

- **WHEN** 配置 `{"channels": {"telegram": {"botToken": "...", "allowedUserIds": [12345, 67890]}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.telegram.allowedUserIds` 为 `[12345, 67890]`

#### Scenario: telegram 配置 allowedChatIds

- **WHEN** 配置 `{"channels": {"telegram": {"botToken": "...", "allowedChatIds": [-100123]}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.telegram.allowedChatIds` 为 `[-100123]`

#### Scenario: telegram 缺少 botToken

- **WHEN** 配置 `{"channels": {"telegram": {"enabled": true}}}`
- **THEN** schema 校验失败，提示 `botToken` 为必需字段

### Requirement: 统一 Secret 解析

系统 SHALL 提供 `resolveSecret` 函数（泛化自 `resolveApiKey`），支持 `env:VAR_NAME` 语法从环境变量读取密钥值。所有密钥类字段（provider apiKey、telegram botToken 等）MUST 使用此函数解析。

#### Scenario: env 引用解析

- **WHEN** 配置值为 `"env:MY_SECRET"`
- **AND** 环境变量 `MY_SECRET` 值为 `"abc123"`
- **THEN** `resolveSecret("env:MY_SECRET")` 返回 `"abc123"`

#### Scenario: env 引用变量未设置

- **WHEN** 配置值为 `"env:MISSING_VAR"`
- **AND** 环境变量 `MISSING_VAR` 未设置
- **THEN** `resolveSecret` 抛出错误，提示变量未设置

#### Scenario: 明文值直接返回

- **WHEN** 配置值为 `"plain-text-token"`
- **THEN** `resolveSecret("plain-text-token")` 返回 `"plain-text-token"`
