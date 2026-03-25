## ADDED Requirements

### Requirement: CLI 入口命令注册

系统 SHALL 提供名为 `woclaw` 的 CLI 二进制入口，使用 commander 注册子命令。

#### Scenario: 执行 woclaw 无参数

- **WHEN** 用户在终端运行 `woclaw`（无参数）
- **THEN** 系统显示帮助信息，列出所有可用子命令及简要说明

#### Scenario: 执行 woclaw --version

- **WHEN** 用户运行 `woclaw --version`
- **THEN** 系统输出当前版本号

### Requirement: gateway 子命令

系统 SHALL 提供 `woclaw gateway` 子命令，用于启动 WebSocket Gateway 服务。

#### Scenario: 启动 Gateway 默认配置

- **WHEN** 用户运行 `woclaw gateway`
- **THEN** 系统在默认端口 10045 启动 WebSocket Gateway
- **AND** 输出 Gateway 运行状态（监听地址、端口）

#### Scenario: 启动 Gateway 自定义端口

- **WHEN** 用户运行 `woclaw gateway --port 3000`
- **THEN** 系统在端口 3000 启动 Gateway

#### Scenario: 启动 Gateway verbose 模式

- **WHEN** 用户运行 `woclaw gateway --verbose`
- **THEN** 系统启动 Gateway 并输出详细日志信息

### Requirement: agent 子命令

系统 SHALL 提供 `woclaw agent` 子命令，用于直接向 Agent 发送消息。

#### Scenario: 发送单条消息

- **WHEN** 用户运行 `woclaw agent --message "hello"`
- **THEN** 系统连接到运行中的 Gateway，发送消息给 Agent，流式输出响应到终端

#### Scenario: Gateway 未运行时发送消息

- **WHEN** 用户运行 `woclaw agent --message "hello"` 但 Gateway 未启动
- **THEN** 系统输出错误信息提示 Gateway 未运行

### Requirement: config 子命令

系统 SHALL 提供 `woclaw config` 子命令，用于查看和修改配置。

#### Scenario: 设置配置值

- **WHEN** 用户运行 `woclaw config set agent.model "openai/gpt-4o"`
- **THEN** 系统将该配置写入 `~/.woclaw/woclaw.json`

#### Scenario: 获取配置值

- **WHEN** 用户运行 `woclaw config get agent.model`
- **THEN** 系统输出该配置项的当前值

#### Scenario: 查看全部配置

- **WHEN** 用户运行 `woclaw config list`
- **THEN** 系统输出所有已配置的键值对
