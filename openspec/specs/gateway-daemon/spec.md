## Purpose

定义 `woclaw gateway` 守护进程模式：PID 文件、`Bun.spawn` detached 启动、与 control plane 协作的优雅关闭与超时降级、以及 daemon 日志文件约定。

## Requirements

### Requirement: PID 文件管理

系统 SHALL 使用 `~/.woclaw/gateway.pid` 文件记录 daemon 进程的 PID，作为进程存活判断和管理操作的依据。

#### Scenario: daemon 启动时写入 PID 文件

- **WHEN** 执行 `woclaw gateway start` 且当前无 daemon 运行
- **THEN** 系统以 detached 子进程启动 gateway
- **AND** 将子进程 PID 写入 `~/.woclaw/gateway.pid`

#### Scenario: PID 文件已存在且进程存活

- **WHEN** 执行 `woclaw gateway start` 且 `~/.woclaw/gateway.pid` 存在
- **AND** PID 对应的进程仍在运行（`process.kill(pid, 0)` 不抛异常）
- **THEN** 系统输出 `"Gateway already running (pid: <pid>)"` 并以 exit code 0 退出

#### Scenario: PID 文件残留但进程已死

- **WHEN** 执行 `woclaw gateway start` 且 `~/.woclaw/gateway.pid` 存在
- **AND** PID 对应的进程不存在
- **THEN** 系统删除残留的 PID 文件和 socket 文件
- **AND** 正常启动新的 daemon 进程

#### Scenario: daemon 正常退出时清理 PID 文件

- **WHEN** daemon 进程收到 SIGTERM 并完成 graceful shutdown
- **THEN** 系统删除 `~/.woclaw/gateway.pid`

### Requirement: Daemon 进程启动

系统 SHALL 通过 `Bun.spawn()` 的 detached 模式启动 gateway 子进程，stdout/stderr 重定向到日志文件。

#### Scenario: detached 子进程启动

- **WHEN** 执行 `woclaw gateway start`
- **THEN** 系统调用 `Bun.spawn()` 启动 `woclaw gateway --_daemon` 子进程
- **AND** 子进程的 stdout 和 stderr 重定向到 `~/.woclaw/gateway.log`
- **AND** 父进程调用 `proc.unref()` 后退出，子进程继续运行

#### Scenario: 启动确认——等待 socket 就绪

- **WHEN** 父进程 spawn 子进程后
- **THEN** 父进程轮询检查 `~/.woclaw/gateway.sock` 是否出现（间隔 200ms，超时 10s）
- **AND** socket 出现后输出 `"Gateway started (pid: <pid>)"` 并退出
- **AND** 超时未出现则输出 `"Gateway failed to start, check ~/.woclaw/gateway.log"` 并以 exit code 1 退出

#### Scenario: --_daemon 内部标记

- **WHEN** gateway 以 `--_daemon` flag 启动
- **THEN** 系统执行完整的 gateway 启动逻辑（agent stack、channels、control plane）
- **AND** 日志输出到文件而非 stdout（由父进程的 stdio 重定向保证）

### Requirement: Graceful Shutdown

系统 SHALL 在收到 stop 命令或 SIGTERM 时执行有序关闭：关闭 control plane → 停止所有 channels → shutdown agent stack → 清理文件。

#### Scenario: stop 命令触发 shutdown

- **WHEN** 执行 `woclaw gateway stop` 且 daemon 正在运行
- **THEN** CLI 通过 Unix socket 发送 `{"command":"shutdown"}`
- **AND** daemon 回复 `{"ok":true}` 后开始 graceful shutdown
- **AND** CLI 轮询 PID 文件直到进程退出（超时 10s）
- **AND** 输出 `"Gateway stopped"`

#### Scenario: stop 命令但 daemon 未运行

- **WHEN** 执行 `woclaw gateway stop` 且无 PID 文件或进程不存在
- **THEN** 系统输出 `"Gateway is not running"` 并以 exit code 0 退出

#### Scenario: shutdown 超时降级为 SIGKILL

- **WHEN** daemon 在收到 shutdown 命令后 10 秒内未退出
- **THEN** CLI 发送 SIGKILL 强制终止
- **AND** 清理 PID 文件和 socket 文件
- **AND** 输出 `"Gateway killed (pid: <pid>)"`

### Requirement: Restart

系统 SHALL 提供 restart 命令，等同于 stop + start 串行执行。

#### Scenario: restart 正在运行的 daemon

- **WHEN** 执行 `woclaw gateway restart` 且 daemon 正在运行
- **THEN** 系统先执行 stop 流程
- **AND** stop 完成后执行 start 流程
- **AND** 输出 `"Gateway restarted (pid: <new-pid>)"`

#### Scenario: restart 但 daemon 未运行

- **WHEN** 执行 `woclaw gateway restart` 且 daemon 未运行
- **THEN** 系统跳过 stop，直接执行 start 流程

### Requirement: 日志文件

系统 SHALL 在 daemon 模式下将所有日志输出到 `~/.woclaw/gateway.log`。

#### Scenario: daemon 日志写入文件

- **WHEN** gateway 以 daemon 模式运行
- **THEN** 所有 logger 输出（info、error、debug）写入 `~/.woclaw/gateway.log`

#### Scenario: 前台模式日志不变

- **WHEN** gateway 以前台模式运行（`woclaw gateway` 无子命令）
- **THEN** 日志行为与当前一致，输出到 stdout/stderr

#### Scenario: logs 命令查看日志

- **WHEN** 执行 `woclaw gateway logs`
- **THEN** 系统输出 `~/.woclaw/gateway.log` 的最后 50 行

#### Scenario: logs 命令指定行数

- **WHEN** 执行 `woclaw gateway logs -n 100`
- **THEN** 系统输出日志文件的最后 100 行

#### Scenario: logs 命令 follow 模式

- **WHEN** 执行 `woclaw gateway logs -f`
- **THEN** 系统持续输出日志文件的新增内容（类似 `tail -f`）
- **AND** 用户按 Ctrl+C 退出

#### Scenario: 日志文件不存在

- **WHEN** 执行 `woclaw gateway logs` 但 `~/.woclaw/gateway.log` 不存在
- **THEN** 系统输出 `"No log file found. Has the gateway been started in daemon mode?"` 并以 exit code 1 退出
