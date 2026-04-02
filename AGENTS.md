# Woclaw — Agent 工作指引

面向在本仓库中改代码的 Agent：先读规范与契约，再动实现。

## OpenSpec（协议与契约的真理来源）

- **`/openspec`**：所有协议与契约的权威来源。在修改行为、对外接口或跨模块约定前，应先到此处查阅；若实现与规范冲突，**优先报告冲突**，不得擅自改协议或凭猜测补全。
- **`openspec/specs/`**：主规范，按能力域分目录，每个域内为 `spec.md`（例如 `gateway/spec.md`、`agent-runtime/spec.md`）。
- **`openspec/changes/`**：进行中的变更（proposal、design、tasks、delta `specs/`）；已完成的变更在 `openspec/changes/archive/`。
- **`openspec/config.yaml`**：OpenSpec 工作流与上下文的配置。

与 OpenSpec 配套的 Cursor skills 在 **`.cursor/skills/openspec-*`**，需要按变更流程推进时可按需使用。

## 项目导航地图（代码落点）

以下为当前 `src/` 中与规范常见对应关系，便于快速定位；**非穷举**，新目录以仓库为准。

| 区域 | 路径 | 说明 |
|------|------|------|
| Agent 运行时与工具 | `src/agent/` | 运行时、工具注册与分发、内置 Provider、记忆、子代理等 |
| 网关 | `src/gateway/` | 协议、路由、会话、守护进程、状态、追踪、控制面等 |
| 渠道 | `src/channels/` | WebChat、Telegram、`bridge`、渠道管理 |
| MCP | `src/mcp/` | MCP 客户端与 Provider |
| CLI | `src/cli/` | 命令行入口与子命令 |
| 配置 | `src/config/` | 配置 schema、加载与默认值 |
| 技能 | `src/skills/` | 技能加载与捆绑技能资源 |
| 引导 | `src/bootstrap/` | 主 Agent 启动相关 |
| 工作区 | `src/workspace/` | 工作区能力 |
| 日志 | `src/logging/` | 日志设施 |

## 执行约束规则

1. **规范优先**：实现须与 **`/openspec`** 中的定义一致；发现冲突时说明冲突点，不要静默偏离规范。
2. **关键规则（仓库级）**：**`CLAUDE.md`** 中的零占位符与类型安全要求对本仓库生效（例如禁止 `any`、边界数据须 Zod 或类型断言等）。
3. **自动化验证**：修改完成后在本仓库根目录执行 **`bun run typecheck`**；并视改动范围运行 **`bun test`** 。

若某项约束在仓库中尚不存在对应脚本或目录，**不要虚构**；以 `package.json` 与 `src/` 实际结构为准。
