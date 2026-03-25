## Requirements

### Requirement: CLI 入口命令注册

系统 SHALL 提供名为 `woclaw` 的 CLI 二进制入口，使用 commander 注册子命令。

#### Scenario: 执行 woclaw 无参数

- **WHEN** 用户在终端运行 `woclaw`（无参数）
- **THEN** 系统显示帮助信息，列出所有可用子命令及简要说明

#### Scenario: 执行 woclaw --version

- **WHEN** 用户运行 `woclaw --version`
- **THEN** 系统输出当前版本号

### Requirement: gateway 子命令

系统 SHALL 提供 `woclaw gateway` 命令组，包含前台模式（默认）和子命令 `start`、`stop`、`restart`、`info`、`logs`，用于启动 Gateway 服务并管理所有已启用 Channel。

#### Scenario: 前台模式（兼容保留）

- **WHEN** 用户运行 `woclaw gateway`（无子命令）
- **THEN** 系统在前台启动 gateway，行为与修改前完全一致
- **AND** 系统在默认端口 10045 启动 Gateway
- **AND** 输出 Gateway 运行状态（监听地址、端口）
- **AND** 输出已启用渠道列表（如 "Channels: webchat, telegram"）
- **AND** 同时启动 control plane socket

#### Scenario: 启动 Gateway 自定义端口

- **WHEN** 用户运行 `woclaw gateway --port 3000`
- **THEN** 系统在端口 3000 启动 Gateway

#### Scenario: 启动 Gateway verbose 模式

- **WHEN** 用户运行 `woclaw gateway --verbose`
- **THEN** 系统启动 Gateway 并输出详细日志信息
- **AND** 各 Channel 的运行状态和消息事件均输出到日志

### Requirement: gateway start 子命令

系统 SHALL 提供 `woclaw gateway start` 子命令，以守护进程模式启动 gateway。

#### Scenario: 成功启动 daemon

- **WHEN** 用户运行 `woclaw gateway start`
- **THEN** 系统以 detached 子进程方式启动 gateway daemon
- **AND** 输出 `"Gateway started (pid: <pid>)"`
- **AND** 命令以 exit code 0 退出

#### Scenario: daemon 已在运行

- **WHEN** 用户运行 `woclaw gateway start` 且 daemon 已在运行
- **THEN** 系统输出 `"Gateway already running (pid: <pid>)"`
- **AND** 命令以 exit code 0 退出

#### Scenario: start 命令支持 --port 和 --verbose

- **WHEN** 用户运行 `woclaw gateway start --port 3000 --verbose`
- **THEN** daemon 在端口 3000 启动，启用 verbose 日志

#### Scenario: start 命令支持 --json 输出

- **WHEN** 用户运行 `woclaw gateway start --json`
- **THEN** 系统输出 JSON 格式结果，如 `{"status":"started","pid":<pid>}`

### Requirement: gateway stop 子命令

系统 SHALL 提供 `woclaw gateway stop` 子命令，停止正在运行的 gateway daemon。

#### Scenario: 成功停止 daemon

- **WHEN** 用户运行 `woclaw gateway stop` 且 daemon 正在运行
- **THEN** 系统通过 control plane 发送 shutdown 命令
- **AND** 等待进程退出后输出 `"Gateway stopped"`

#### Scenario: daemon 未运行

- **WHEN** 用户运行 `woclaw gateway stop` 且 daemon 未运行
- **THEN** 系统输出 `"Gateway is not running"`

#### Scenario: stop 命令支持 --json 输出

- **WHEN** 用户运行 `woclaw gateway stop --json`
- **THEN** 系统输出 JSON 格式结果，如 `{"status":"stopped"}` 或 `{"status":"not_running"}`

### Requirement: gateway restart 子命令

系统 SHALL 提供 `woclaw gateway restart` 子命令，重启 gateway daemon。

#### Scenario: 重启正在运行的 daemon

- **WHEN** 用户运行 `woclaw gateway restart` 且 daemon 正在运行
- **THEN** 系统先停止再启动，输出 `"Gateway restarted (pid: <new-pid>)"`

#### Scenario: daemon 未运行时 restart

- **WHEN** 用户运行 `woclaw gateway restart` 且 daemon 未运行
- **THEN** 系统直接启动，输出 `"Gateway started (pid: <pid>)"`

#### Scenario: restart 命令支持 --json 输出

- **WHEN** 用户运行 `woclaw gateway restart --json`
- **THEN** 系统输出 JSON 格式结果，如 `{"status":"restarted","pid":<pid>}`

### Requirement: gateway info 子命令

系统 SHALL 提供 `woclaw gateway info` 子命令，显示 gateway daemon 的运行时状态。

#### Scenario: 人类可读输出

- **WHEN** 用户运行 `woclaw gateway info` 且 daemon 正在运行
- **THEN** 系统输出格式化的状态信息，包含：进程信息（pid、uptime、内存）、channels 状态、sessions 摘要、agent 配置、active runs（含父子层级）、已注册的子 agent 类型、最近完成的 runs

#### Scenario: JSON 输出

- **WHEN** 用户运行 `woclaw gateway info --json` 且 daemon 正在运行
- **THEN** 系统输出 control plane info 命令的原始 JSON 响应

#### Scenario: daemon 未运行

- **WHEN** 用户运行 `woclaw gateway info` 且 daemon 未运行
- **THEN** 系统输出 `"Gateway is not running"`
- **AND** 命令以 exit code 1 退出

#### Scenario: daemon 未运行时 --json 输出

- **WHEN** 用户运行 `woclaw gateway info --json` 且 daemon 未运行
- **THEN** 系统输出 `{"error":"not_running"}`
- **AND** 命令以 exit code 1 退出

### Requirement: gateway logs 子命令

系统 SHALL 提供 `woclaw gateway logs` 子命令，查看 daemon 日志文件内容。

#### Scenario: 查看最近日志

- **WHEN** 用户运行 `woclaw gateway logs`
- **THEN** 系统输出 `~/.woclaw/gateway.log` 的最后 50 行

#### Scenario: 指定行数

- **WHEN** 用户运行 `woclaw gateway logs -n 100`
- **THEN** 系统输出日志文件的最后 100 行

#### Scenario: follow 模式

- **WHEN** 用户运行 `woclaw gateway logs -f`
- **THEN** 系统持续输出日志文件的新增内容
- **AND** Ctrl+C 退出

#### Scenario: 日志文件不存在

- **WHEN** 用户运行 `woclaw gateway logs` 但日志文件不存在
- **THEN** 系统输出 `"No log file found. Has the gateway been started in daemon mode?"`
- **AND** 命令以 exit code 1 退出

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
