## Why

当前 `woclaw gateway` 只能前台阻塞运行，无法后台守护、无法查看运行状态、无法优雅重启。作为个人 AI OS，gateway 应具备守护进程能力和运行时可观测性——用户需要知道"当前有哪些 agent 在跑、跑到哪一步了"，而不是对着一个黑盒进程。

## What Changes

- 新增 `woclaw gateway start` 子命令，以 detached 子进程方式启动 gateway daemon
- 新增 `woclaw gateway stop` 子命令，向 daemon 发送 graceful shutdown
- 新增 `woclaw gateway restart` 子命令（stop + start）
- 新增 `woclaw gateway info` 子命令，查询 daemon 运行状态（进程信息、channels、sessions、active agent runs、已注册子 agent 类型）
- 新增 `woclaw gateway logs` 子命令，tail daemon 日志文件
- 所有新增管理命令支持 `--json` flag 输出 JSON 格式
- 保留 `woclaw gateway`（无子命令）为前台模式，不破坏兼容性
- 引入 **RuntimeTracker**，追踪 master/sub-agent 运行实例的生命周期和状态
- 引入 **Control Plane**，通过 Unix socket 提供 daemon 管理面 IPC，独立于用户面 channels
- RuntimeTracker 保留最近 100 条已完成 run 的历史记录，供 `info` 查询

## Capabilities

### New Capabilities

- `gateway-daemon`: 守护进程生命周期管理——PID 文件、detached 进程启动、graceful shutdown、日志文件重定向、restart 流程
- `runtime-tracker`: Agent 运行时状态追踪——active runs 的注册/更新/完成、run 树状关系（master→sub-agent）、历史 runs 保留、状态快照聚合
- `control-plane`: 管理面 IPC 通道——Unix socket 服务端/客户端、JSON 协议（info/health/shutdown 命令）、与用户面 channels 解耦

### Modified Capabilities

- `cli`: 新增 `gateway start|stop|restart|info|logs` 子命令，所有管理命令支持 `--json` flag
- `gateway`: 集成 control plane socket 启动/关闭、集成 RuntimeTracker、daemon 模式下日志输出到文件而非 stdout

## Impact

- **新增文件**: `src/gateway/daemon.ts`（PID/进程管理）、`src/gateway/tracker.ts`（RuntimeTracker）、`src/gateway/control-plane.ts`（Unix socket 服务）、`src/cli/gateway-*.ts`（新子命令）
- **修改文件**: `src/cli/gateway.ts`（拆分为子命令结构）、`src/gateway/router.ts`（接入 tracker）、`src/channels/bridge.ts`（接入 tracker）、`src/agent/tools/dispatch.ts`（接入 tracker）、`src/bootstrap/master-agent.ts`（传递 tracker 实例）
- **运行时文件**: `~/.woclaw/gateway.pid`、`~/.woclaw/gateway.log`、`~/.woclaw/gateway.sock`
- **依赖**: 无新外部依赖（Bun 原生支持 Unix socket、detached spawn、file I/O）
