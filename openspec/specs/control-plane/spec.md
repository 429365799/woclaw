## Purpose

定义 Gateway 在 `~/.woclaw/gateway.sock` 上提供的 Unix socket 管理平面：接受 CLI 与自动化工具的 JSON 命令，返回运行时快照、健康检查与优雅关闭能力。

## Requirements

### Requirement: Unix Socket 服务端

系统 SHALL 在 `~/.woclaw/gateway.sock` 上启动 Unix socket 服务，接受管理命令。该服务独立于用户面 channels（webchat、telegram），即使所有 channels 关闭也可达。

#### Scenario: socket 服务随 gateway 启动

- **WHEN** gateway 启动（前台或 daemon 模式）
- **THEN** 系统在 `~/.woclaw/gateway.sock` 上监听连接
- **AND** 若 socket 文件已存在（残留），先删除再监听

#### Scenario: socket 服务随 gateway 关闭

- **WHEN** gateway 进入 shutdown 流程
- **THEN** 系统关闭 socket 服务
- **AND** 删除 `~/.woclaw/gateway.sock` 文件

#### Scenario: 接受单次请求-响应

- **WHEN** CLI 客户端连接 socket 并发送一行 JSON
- **THEN** 服务端解析命令、执行、返回一行 JSON 响应
- **AND** 响应发送后关闭该连接

#### Scenario: 非法 JSON 请求

- **WHEN** 客户端发送无法解析为 JSON 的数据
- **THEN** 服务端返回 `{"ok":false,"error":"invalid request"}` 并关闭连接

### Requirement: info 命令

系统 SHALL 通过 control plane 提供 `info` 命令，返回 gateway 运行时的完整状态快照。

#### Scenario: info 返回完整快照

- **WHEN** 客户端发送 `{"command":"info"}`
- **THEN** 服务端返回 JSON 包含以下字段：
  - `process`: `{ pid, uptimeSeconds, memoryMB }`
  - `config`: `{ model, providerBaseUrl, providerStyle, port, bind }`
  - `channels`: `[{ name, status }]`
  - `sessions`: `{ total, list: [{ id, agentType, messageCount, lastActive }] }`
  - `agent`: `{ toolCount, mcpServers }`
  - `runs`: `{ active: [AgentRun...], recentHistory: [AgentRun...] }`
  - `subAgentTypes`: `[{ name, description }]`

#### Scenario: info 返回空列表当无活跃内容

- **WHEN** 客户端发送 `{"command":"info"}` 且无任何 session 和 active run
- **THEN** 返回 `sessions.total` 为 0、`sessions.list` 为空数组
- **AND** `runs.active` 为空数组

### Requirement: health 命令

系统 SHALL 通过 control plane 提供 `health` 命令，返回简化的健康状态。

#### Scenario: health 返回健康状态

- **WHEN** 客户端发送 `{"command":"health"}`
- **THEN** 服务端返回 `{"ok":true,"data":{"status":"healthy","uptimeSeconds":<n>}}`

### Requirement: shutdown 命令

系统 SHALL 通过 control plane 提供 `shutdown` 命令，触发 graceful shutdown。

#### Scenario: shutdown 触发 graceful 关闭

- **WHEN** 客户端发送 `{"command":"shutdown"}`
- **THEN** 服务端返回 `{"ok":true}`
- **AND** daemon 开始 graceful shutdown 流程（关闭 control plane → 停止 channels → shutdown stack → 清理文件）

### Requirement: 未知命令处理

系统 SHALL 对未识别的 command 返回错误。

#### Scenario: 发送未知命令

- **WHEN** 客户端发送 `{"command":"foobar"}`
- **THEN** 服务端返回 `{"ok":false,"error":"unknown command: foobar"}`
