## MODIFIED Requirements

### Requirement: 配置文件读写

系统 SHALL 使用 `~/.woclaw/woclaw.json` 作为用户配置文件，支持 JSON 格式读写。配置 schema 使用 `agents` 块定义各角色的模型和 provider 绑定，`mcpServers` 块声明 MCP server 连接。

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
