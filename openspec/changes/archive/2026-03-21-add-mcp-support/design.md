## Context

当前 woclaw agent 的工具系统在 `src/agent/tools/index.ts` 中硬编码了 bash 和 dispatch_agent 两个工具。`createToolRegistry()` 是同步函数，直接创建 Map 并注册工具。这种方式无法支持外部工具源（如 MCP server），也无法在不修改 registry 代码的情况下添加新工具。

MCP 已成为 AI agent 连接外部工具的行业标准。官方 TypeScript SDK (`@modelcontextprotocol/client`) 已确认 Bun 兼容，支持 stdio、StreamableHTTP、SSE 三种传输方式。

## Goals / Non-Goals

**Goals:**

- 引入 ToolProvider 抽象，将工具注册从硬编码改为可扩展的 provider 聚合模式
- 实现 MCP Client，支持通过 stdio 和 HTTP/SSE 连接外部 MCP server
- MCP server 的工具自动发现并注册到 agent 的工具列表
- MCP server 的 instructions 自动注入到 agent system prompt
- 声明式配置：用户在 `woclaw.json` 中配置 `mcpServers` 即可启用
- 优雅的生命周期管理：gateway 启动时连接、关闭时断开、单个 server 失败不影响整体

**Non-Goals:**

- 不实现 ScriptProvider（将 CLI 命令包装为工具）——等有真实需求再加
- 不实现 MCP Server 端（将 woclaw 能力暴露给外部客户端）
- 不改变子 Agent 的工具隔离机制（子 Agent 不走 provider 聚合流程）
- 不支持 MCP 的 resources / prompts / sampling 等高级功能（第一版只做 tools）
- 不实现 MCP server 运行时热重载（重启 gateway 生效）

## Decisions

### Decision 1: 使用 MCP 官方 SDK 而非手写 JSON-RPC

**选择**: 使用 `@modelcontextprotocol/client`

**替代方案**: 手写 JSON-RPC over stdio（约 150 行）

**理由**:
- SDK 的唯一 peer dependency 是 zod（项目已有）
- 手写仅支持 stdio；SDK 免费提供 StreamableHTTP + SSE 支持
- SDK 处理了 capability negotiation、tool list changed 通知、error 分类等边界情况
- 官方维护，协议升级时跟得上

### Decision 2: 配置键用 `mcpServers` 而非统一的 `tools`

**选择**: `mcpServers` 顶层配置键

**替代方案**: 统一 `tools` 块，用 `type` 区分 script/mcp

**理由**:
- 砍掉 ScriptProvider 后，`tools` 里只剩 mcp 一种类型，命名 misleading
- Claude Desktop / Cursor / Cline 全部使用 `mcpServers`，行业惯例
- 用户可以直接复制其他工具的 MCP 配置，零迁移成本
- 未来如需 ScriptProvider，新增 `scriptTools` 块即可

### Decision 3: MCP 工具命名使用 `mcp_{server}_{tool}` 前缀

**选择**: `mcp_{serverName}_{toolName}`

**替代方案**:
- 平坦命名（不加前缀）——冲突时不可预测
- `server.tool` 点分隔——部分 LLM 对 `.` 处理不好
- 可配置别名——配置复杂度高

**理由**:
- 与 Cursor 的命名方式一致
- `mcp_` 前缀让 ToolRegistry 可以快速路由到 McpProvider
- LLM 看到 `mcp_` 前缀就知道这是外部工具
- 内建工具无前缀（`bash`、`dispatch_agent`），区分清晰

### Decision 4: 子 Agent 工具隔离保持现状

**选择**: 子 Agent 不走 ToolProvider 聚合流程

**替代方案**:
- 子 Agent 定义自己的 provider 数组（灵活但复杂）
- ToolRegistry 支持 subset/filter（简单但不够灵活）

**理由**:
- 当前子 Agent 只有 BrowserAgent，只需受限 bash，不需要 MCP
- 第一版减少变更范围，子 Agent 仍直接构造受限 ToolRegistry
- 未来子 Agent 需要 MCP 时再升级为方案 A（自己的 provider 数组）

### Decision 5: ToolProvider 接口设计

核心接口：

```typescript
interface ToolEntry {
  definition: ToolDefinition;
  execute: (args: Record<string, unknown>) => Promise<string>;
}

interface ToolProvider {
  name: string;
  init?(): Promise<void>;
  shutdown?(): Promise<void>;
  getTools(): ToolEntry[];
}
```

**BuiltinProvider**: 包装 bash + dispatch_agent，mode/allowedCommands 作为构造参数。
**McpProvider**: 每个 MCP server 对应一个实例，init() 时连接并 listTools()，getTools() 返回带命名空间前缀的工具。

### Decision 6: 生命周期与错误处理

- MCP 连接在 gateway 启动时建立（`provider.init()`），关闭时断开（`provider.shutdown()`）
- 单个 MCP server 连接失败：打 warning 日志，跳过该 server，不阻止启动
- 运行时 MCP 断连：该 server 的工具调用返回 `"Error: MCP server '<name>' is not connected"`
- 不实现自动重连（重启 gateway 即可）

## Risks / Trade-offs

- [SDK Bun 兼容性] SDK 声称支持 Bun，但 StdioClientTransport 内部可能使用 Node.js child_process API → 需要在实现时验证 stdio transport 在 Bun 下正常工作，如有问题可降级为手写 stdio 通信
- [Breaking Change] `createToolRegistry` 从同步改为异步，签名变化 → 影响范围有限（仅 `runtime.ts` 和测试文件调用），且 `createAgentRuntime` 已经是 async
- [工具数量爆炸] 如果用户配置大量 MCP server，LLM 上下文中工具定义可能很长 → 第一版不做工具筛选，后续可加工具优先级或懒加载
- [MCP SDK 体积] SDK 可能引入较多代码 → 对 Bun 运行时影响不大，woclaw 不是浏览器应用
