## Context

当前 `woclaw gateway` 是一个前台阻塞进程。用户必须保持终端开着，没有进程管理能力（start/stop/restart），也没有运行时可观测性——无法知道 gateway 内部有多少 session 活跃、哪些 agent run 正在执行、执行到了哪一步。

现有代码的关键状态：
- **Sessions**: 内存 `Map<string, Session>`，已有 `listSessions()` 但无法从外部查询
- **Agent runs**: 唯一追踪点是 `router.ts` 的 `abortControllers` Map（只有 sessionId→AbortController）
- **Sub-agent dispatch**: `dispatch.ts` 里的 `runSubAgent()` 创建子 session 但不追踪运行状态
- **Channel 状态**: `ChannelManager` 有 `listNames()` 但无运行时 health 信息
- **IPC**: 不存在。`woclaw agent` 通过 WebSocket 走用户面协议

## Goals / Non-Goals

**Goals:**
- Gateway 可作为守护进程后台运行，支持 start/stop/restart 生命周期管理
- 提供管理面 IPC（Unix socket），与用户面 channels 解耦
- 追踪所有 agent run 的生命周期（master 和 sub-agent），支持树状父子关系
- `info` 命令输出完整运行时快照：进程信息、channels、sessions、active runs、agent 配置、历史 runs
- 所有管理命令支持 `--json` 输出
- 已完成的 runs 保留最近 100 条历史记录

**Non-Goals:**
- Session 持久化（重启后 session 清空，不做恢复）
- Web dashboard / 管理 UI
- 远程管理（Unix socket 仅本机可达）
- Agent run 的 metrics/monitoring（不做 Prometheus 等集成）
- 日志聚合/日志轮转（仅写文件，用户自行管理）

## Decisions

### D1: 进程管理——Bun.spawn detached + PID 文件

**选择**: 使用 `Bun.spawn()` 的 `detached` 模式启动子进程，PID 写入 `~/.woclaw/gateway.pid`。

**替代方案**:
- pm2 / systemd：引入外部依赖，对个人工具过重
- 双 fork（传统 Unix daemon）：Bun 不支持 `fork()`，且 detached spawn 已满足需求

**理由**: 零依赖，Bun 原生支持。PID 文件是 Unix 守护进程的标准模式，简单可靠。

**实现要点**:
- `start`: 检查 PID 文件 + `process.kill(pid, 0)` 验证进程存活 → spawn detached → 写 PID → 等待 socket 文件出现确认启动成功
- `stop`: 读 PID → SIGTERM → 轮询等待进程退出（超时 5s 后 SIGKILL）→ 清理 PID 文件
- `restart`: stop + start 串行执行
- daemon 进程内部：SIGTERM handler 中先关闭 control plane socket → stopAll channels → shutdown agent stack → 清理 PID 和 socket 文件

### D2: 管理面——独立 Unix Socket

**选择**: 在 `~/.woclaw/gateway.sock` 上启动 Unix socket 服务，作为管理面 IPC 通道。

**替代方案**:
- 复用 WebChat HTTP 端口加 `/_/` 前缀路由：webchat 可能被禁用，管理面不应依赖用户面
- 状态文件轮询：延迟高，信息量有限，无法支持 shutdown 等控制操作
- TCP 端口：需要额外端口配置，且本机管理不需要网络

**理由**: Unix socket 仅本机可达（安全）、无端口冲突、即使所有 channels 关闭也可管理。Bun 的 `Bun.listen({ unix: ... })` 原生支持。

**协议**: JSON-over-line，每个连接一个请求一个响应然后关闭：
```
→ {"command":"info"}
← {"ok":true,"data":{...}}

→ {"command":"health"}
← {"ok":true,"data":{"status":"healthy"}}

→ {"command":"shutdown"}
← {"ok":true}
(daemon begins graceful shutdown)
```

### D3: RuntimeTracker——集中式状态收集器 + 装饰器模式

**选择**: 单例 `RuntimeTracker` + `withTracking()` 装饰器包装 AgentRuntime，dispatch.ts 中显式调用。

**替代方案**:
- 纯显式插桩：每个执行路径都手动调用 tracker，容易遗漏
- EventEmitter/事件驱动：额外复杂度，且 tracker 需要的是同步状态而非异步事件
- 纯装饰器：无法覆盖 dispatch 内部的子 agent 创建

**理由**: 装饰器覆盖 master agent 的 run 循环（自动追踪 LLM streaming 和 tool execution 状态切换），dispatch 中子 agent 的追踪是手动的（因为子 agent 的创建本身就是显式的）。两者结合，既不侵入原有 runtime 逻辑，又不遗漏执行路径。

**AgentRun 数据结构**:
```typescript
interface AgentRun {
  id: string;              // 唯一标识
  type: string;            // "master" | "browser" | ...
  sessionId: string;
  channel?: string;        // "webchat" | "telegram:12345"
  parentRunId?: string;    // 子 agent 指向父 run
  task?: string;           // 子 agent 的任务描述
  startedAt: Date;
  endedAt?: Date;
  status: "llm_streaming" | "tool_executing" | "completed" | "errored" | "aborted";
  currentTool?: string;    // 当前正在执行的工具名
  error?: string;          // 错误信息（如果 status 是 errored）
}
```

**历史保留策略**: 环形缓冲区，保留最近 100 条已完成的 run。新 run 完成时，若历史队列已满，移除最旧的。

### D4: GatewayState——快照聚合

`info` 命令需要的完整快照由 `GatewayState` 聚合，它引用（不拥有）各个子系统：

```
GatewayState.snapshot() → {
  process:   { pid, uptime, memoryMB }
  config:    { model, provider, port, bind }
  channels:  [ { name, status, detail } ]
  sessions:  { total, list: [{ id, channel, messageCount, lastActive }] }
  agent:     { toolCount, mcpServers: [...] }
  runs:      { active: [...], recentHistory: [...] }
  subAgents: [ { name, description } ]   // 注册表中的类型
}
```

### D5: CLI 子命令结构

当前 `woclaw gateway` 注册为一个 action。改为子命令组：

```
woclaw gateway             → 前台模式（保持兼容，等同于当前行为）
woclaw gateway start       → daemon 模式
woclaw gateway stop
woclaw gateway restart
woclaw gateway info [--json]
woclaw gateway logs [-f] [-n <lines>]
```

前台模式和 daemon 模式共享同一个 gateway 启动逻辑（`startGateway()` 函数），区别仅在于：
- 前台模式：直接在当前进程运行，日志输出到 stdout
- daemon 模式：spawn detached 子进程，日志输出到文件

### D6: 日志处理

- daemon 模式下 stdout/stderr 重定向到 `~/.woclaw/gateway.log`
- `woclaw gateway logs` 命令读取该文件（`-f` 用 `tail -f` 语义，`-n` 指定行数）
- 前台模式日志行为不变（输出到终端）
- 不做日志轮转，文件无限增长，用户自行管理（Non-Goal）

## Risks / Trade-offs

- **[PID 文件残留]** → 进程异常退出（SIGKILL、OOM）时 PID 文件不会被清理。Mitigation: `start` 时检查 PID 文件对应的进程是否存活，不存活则清理残留 PID 并正常启动。
- **[Socket 文件残留]** → 同上。Mitigation: `start` 时如果 socket 文件存在但连接失败，删除残留 socket 文件后启动。
- **[Tracker 内存开销]** → 100 条历史 run 的内存占用。Mitigation: 每条 run 数据量很小（几百字节），100 条约 50KB，可忽略。
- **[前台/daemon 行为分裂]** → 两种模式的 gateway 逻辑需保持一致。Mitigation: 抽取共享的 `startGateway()` 函数，前台和 daemon 仅在进程管理层面不同。
- **[Unix socket 不支持 Windows]** → Mitigation: woclaw 定位为个人 AI OS，目标平台为 macOS/Linux，暂不考虑 Windows。
