## 1. RuntimeTracker 核心

- [x] 1.1 创建 `src/gateway/tracker.ts`，定义 `AgentRun` 接口和 `RuntimeTracker` 类（startRun / updateRun / endRun / getActiveRuns / getRecentRuns），历史队列上限 100 条环形缓冲
- [x] 1.2 创建 `withTracking()` 装饰器函数，包装 `AgentRuntime`，在 run 循环中自动追踪 tool_call→tool_executing / tool_result→llm_streaming 状态切换
- [x] 1.3 编写 `src/gateway/__tests__/tracker.test.ts`：测试 startRun、updateRun、endRun 生命周期；测试 getActiveRuns 过滤；测试历史队列满时淘汰最旧记录；测试 withTracking 装饰器透传 chunk

## 2. GatewayState 聚合

- [x] 2.1 创建 `src/gateway/state.ts`，定义 `GatewayState` 类，接收 tracker / channelManager / config / agentStack 等引用，提供 `snapshot()` 方法聚合完整状态（process / config / channels / sessions / agent / runs / subAgentTypes）
- [x] 2.2 编写 `src/gateway/__tests__/state.test.ts`：测试 snapshot() 返回结构完整性；测试空状态（无 session、无 active run）场景

## 3. Control Plane（Unix Socket）

- [x] 3.1 创建 `src/gateway/control-plane.ts`，使用 `Bun.listen({ unix })` 实现 socket 服务端，支持 info / health / shutdown 命令，JSON-over-line 协议
- [x] 3.2 创建 `src/gateway/control-client.ts`，实现 CLI 侧的 socket 客户端工具函数：`sendCommand(socketPath, command)` → Promise<JSON>
- [x] 3.3 编写 `src/gateway/__tests__/control-plane.test.ts`：测试 info 返回完整 snapshot；测试 health 返回 status；测试未知命令返回错误；测试非法 JSON 返回错误

## 4. Daemon 进程管理

- [x] 4.1 创建 `src/gateway/daemon.ts`，实现 PID 文件读写、进程存活检测（`process.kill(pid, 0)`）、残留文件清理、detached spawn 启动、启动确认（轮询 socket 文件）、stop（socket shutdown + 轮询 PID 退出 + SIGKILL 降级）、restart
- [x] 4.2 编写 `src/gateway/__tests__/daemon.test.ts`：测试 PID 文件写入和读取；测试进程存活检测（mock）；测试残留 PID 文件清理逻辑

## 5. Gateway 启动流程重构

- [x] 5.1 从 `src/cli/gateway.ts` 提取共享启动逻辑到 `src/gateway/start.ts` 函数 `startGateway(config)`，返回 `{ state, shutdown }` —— 前台模式和 daemon 模式复用同一函数
- [x] 5.2 在 `startGateway()` 中集成 RuntimeTracker（创建实例、withTracking 包装 agent）、GatewayState、Control Plane socket 启动
- [x] 5.3 修改 `src/channels/bridge.ts`，`createChannelBridge()` 接受可选 `tracker` 参数，在 chat 开始/结束时调用 tracker.startRun / endRun，传递 channel composite key
- [x] 5.4 修改 `src/agent/tools/dispatch.ts`，`runSubAgent()` 接受可选 `tracker` 参数，创建子 agent run 记录（含 parentRunId 和 task），执行完成/失败时 endRun
- [x] 5.5 修改 `src/bootstrap/master-agent.ts`，`createAgentStack()` 接受可选 `tracker`，传递到 dispatch 和 bridge

## 6. CLI 子命令注册

- [x] 6.1 重构 `src/cli/gateway.ts`：将 `gateway` 从单个 action 改为子命令组；保留无子命令时的前台模式行为（调用 `startGateway()`）；前台模式下也启动 control plane socket
- [x] 6.2 注册 `gateway start` 子命令：调用 daemon.ts 的 start 逻辑，支持 `--port`、`--verbose`、`--json` 选项
- [x] 6.3 注册 `gateway stop` 子命令：调用 daemon.ts 的 stop 逻辑，支持 `--json`
- [x] 6.4 注册 `gateway restart` 子命令：调用 stop + start，支持 `--port`、`--verbose`、`--json`
- [x] 6.5 注册 `gateway info` 子命令：通过 control-client 发送 info 命令，人类可读格式化输出（进程信息、channels、sessions、active runs 树状展示、子 agent 类型、最近历史 runs），支持 `--json` 直接输出原始 JSON
- [x] 6.6 注册 `gateway logs` 子命令：读取 `~/.woclaw/gateway.log`，支持 `-n <lines>` 和 `-f` 选项

## 7. Info 格式化输出

- [x] 7.1 创建 `src/cli/format-info.ts`，将 info JSON 数据格式化为人类可读文本：分区展示 Process / Channels / Sessions / Agent Config / Active Runs（树状缩进 master→sub-agent）/ Sub-Agent Types / Recent Runs
- [x] 7.2 编写 `src/cli/__tests__/format-info.test.ts`：测试有 active runs 含父子关系时的格式化输出；测试空状态时的格式化输出；测试 --json 模式直接输出原始 JSON

## 8. 集成测试

- [x] 8.1 编写 `src/gateway/__tests__/daemon-integration.test.ts`：实际 spawn daemon 进程 → 验证 PID 文件存在 → 通过 socket 发送 info 命令 → 验证返回结构 → 通过 socket 发送 shutdown → 验证进程退出和文件清理
- [x] 8.2 编写 `src/gateway/__tests__/tracker-integration.test.ts`：模拟一次完整的 agent run（mock LLM 返回 tool_call + text），验证 tracker 记录了完整的状态流转（llm_streaming → tool_executing → llm_streaming → completed），验证 run 进入历史队列
