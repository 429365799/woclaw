## ADDED Requirements

### Requirement: MCP Client 连接管理

系统 SHALL 提供 McpClientManager，管理多个 MCP server 连接的生命周期。每个 MCP server 对应一个独立的 Client 实例。

#### Scenario: 连接 stdio 类型 MCP server

- **WHEN** 配置中包含 `{"mcpServers": {"filesystem": {"transport": "stdio", "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]}}}`
- **THEN** 系统通过 StdioClientTransport 启动子进程并建立 MCP 连接
- **AND** 连接成功后调用 `listTools()` 获取该 server 的工具列表

#### Scenario: 连接 HTTP 类型 MCP server

- **WHEN** 配置中包含 `{"mcpServers": {"remote": {"transport": "http", "url": "http://localhost:3000/mcp"}}}`
- **THEN** 系统通过 StreamableHTTPClientTransport 建立连接
- **AND** 连接失败时自动降级到 SSEClientTransport 重试

#### Scenario: 单个 MCP server 连接失败

- **WHEN** 某个 MCP server 连接超时或进程启动失败
- **THEN** 系统打印警告日志，记录失败的 server 名称和错误信息
- **AND** 跳过该 server，继续连接其他 server
- **AND** 不阻止 gateway 正常启动

#### Scenario: 所有 MCP server 连接失败

- **WHEN** 配置的所有 MCP server 均连接失败
- **THEN** gateway 仍正常启动（内建工具 bash、dispatch_agent 仍可用）
- **AND** 日志中打印所有失败的 server 列表

#### Scenario: 未配置任何 MCP server

- **WHEN** 配置中没有 `mcpServers` 字段或为空对象
- **THEN** 系统正常启动，不创建任何 MCP 连接
- **AND** 工具列表仅包含内建工具

### Requirement: MCP 工具发现

系统 SHALL 在 MCP 连接建立后自动发现该 server 暴露的所有工具，并转换为系统内部的 ToolDefinition 格式。

#### Scenario: 工具定义转换

- **WHEN** MCP server 暴露了名为 `read_file` 的工具，server 名称为 `filesystem`
- **THEN** 系统将其注册为 `mcp_filesystem_read_file`
- **AND** 工具的 description 和 parameters 保持与 MCP server 定义一致

#### Scenario: MCP 工具名称空间隔离

- **WHEN** 两个 MCP server 分别暴露了同名工具 `search`
- **THEN** 系统分别注册为 `mcp_serverA_search` 和 `mcp_serverB_search`
- **AND** 不发生名称冲突

#### Scenario: MCP 工具与内建工具不冲突

- **WHEN** MCP server 暴露了名为 `bash` 的工具
- **THEN** 系统将其注册为 `mcp_{serverName}_bash`
- **AND** 内建的 `bash` 工具不受影响

### Requirement: MCP 工具调用

系统 SHALL 在 LLM 返回 MCP 工具调用时，将请求转发到对应的 MCP server 执行。

#### Scenario: 正常工具调用

- **WHEN** LLM 返回 tool_call `{"name": "mcp_filesystem_read_file", "arguments": {"path": "/tmp/test.txt"}}`
- **THEN** 系统解析 server 名称 `filesystem` 和工具名称 `read_file`
- **AND** 调用对应 MCP Client 的 `callTool("read_file", {"path": "/tmp/test.txt"})`
- **AND** 将 MCP 响应的 content 转为字符串返回给 runtime

#### Scenario: 调用已断连 server 的工具

- **WHEN** LLM 调用某个已断连 MCP server 的工具
- **THEN** 系统返回错误字符串 `"Error: MCP server '<serverName>' is not connected"`

#### Scenario: MCP 工具执行报错

- **WHEN** MCP server 返回 `isError: true` 的工具结果
- **THEN** 系统将错误内容作为工具结果返回给 runtime（不抛异常）

### Requirement: MCP 连接关闭

系统 SHALL 在 gateway 关闭时优雅断开所有 MCP 连接。

#### Scenario: 正常关闭

- **WHEN** gateway 收到关闭信号
- **THEN** 系统依次调用每个 MCP Client 的 `close()` 方法
- **AND** stdio 类型的 server 子进程被正常终止

#### Scenario: 关闭超时

- **WHEN** 某个 MCP Client 的 `close()` 调用超过 5 秒
- **THEN** 系统强制终止该连接
- **AND** 继续关闭其他 MCP 连接

### Requirement: MCP Server Instructions

系统 SHALL 收集已连接 MCP server 的 instructions 并注入到 agent 的 system prompt 中。

#### Scenario: Server 提供 instructions

- **WHEN** MCP server 在初始化时返回了 instructions 字符串
- **THEN** 该 instructions 被注入到 agent system prompt 的 Tool Guidelines 段之后
- **AND** 格式为 `### MCP Server: <serverName>\n<instructions>`

#### Scenario: Server 未提供 instructions

- **WHEN** MCP server 未返回 instructions
- **THEN** system prompt 中不包含该 server 的 instructions 段
