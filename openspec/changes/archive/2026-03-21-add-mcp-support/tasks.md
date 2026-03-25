## 1. 依赖和接口定义

- [x] 1.1 安装 `@modelcontextprotocol/client` 依赖：`bun add @modelcontextprotocol/client`
- [x] 1.2 创建 `src/agent/tools/provider.ts`：定义 `ToolEntry` 和 `ToolProvider` 接口（name、init?、shutdown?、getTools）

## 2. BuiltinProvider

- [x] 2.1 创建 `src/agent/tools/builtin-provider.ts`：实现 BuiltinProvider，构造参数接收 `mode` 和 `allowedCommands`，`getTools()` 返回 bash 和/或 dispatch_agent 的 ToolEntry
- [x] 2.2 编写 BuiltinProvider 单元测试：验证 master 模式返回 bash + dispatch_agent，sub-agent 模式仅返回受限 bash

## 3. MCP Client Manager

- [x] 3.1 创建 `src/mcp/client-manager.ts`：实现 McpClientManager 类，管理多个 MCP Client 实例的连接/断开生命周期
- [x] 3.2 实现 `connectAll(mcpServersConfig)` 方法：遍历配置，为每个 server 创建 Client + Transport 并连接，单个失败打 warning 跳过
- [x] 3.3 实现 `disconnectAll()` 方法：依次关闭所有 MCP Client 连接，单个超时 5s 强制终止
- [x] 3.4 实现 stdio transport 创建：使用 StdioClientTransport，传入 command、args、env
- [x] 3.5 实现 HTTP transport 创建：先尝试 StreamableHTTPClientTransport，失败后降级到 SSEClientTransport
- [x] 3.6 实现 `getInstructions()` 方法：收集所有已连接 server 的 instructions 字符串

## 4. McpProvider

- [x] 4.1 创建 `src/mcp/mcp-provider.ts`：实现 ToolProvider 接口，每个 McpProvider 实例对应一个 MCP server
- [x] 4.2 实现 `init()` 方法：调用 McpClientManager 建立连接，调用 `client.listTools()` 获取工具列表
- [x] 4.3 实现 `getTools()` 方法：将 MCP Tool 转换为 ToolEntry，工具名称添加 `mcp_{serverName}_` 前缀
- [x] 4.4 实现 `execute()` 方法：解析前缀还原原始 tool name，调用 `client.callTool()`，处理 isError 和 content 序列化
- [x] 4.5 实现 `shutdown()` 方法：调用 client.close() 断开连接

## 5. Config Schema 更新

- [x] 5.1 更新 `src/config/schema.ts`：新增 `mcpServers` 配置字段，支持 stdio（command + args + env?）和 http（url）两种 transport，默认空对象
- [x] 5.2 更新 `src/config/defaults.ts`：defaultConfig 中添加 `mcpServers: {}`

## 6. ToolRegistry 重构

- [x] 6.1 重构 `src/agent/tools/index.ts`：`createToolRegistry` 改为 async 函数，接收 `ToolProvider[]` 参数，聚合所有 provider 的 getTools()
- [x] 6.2 ToolRegistry 新增 `shutdown()` 方法：依次调用所有 provider 的 shutdown()
- [x] 6.3 保留子 Agent 的旧路径：新增 `createSubAgentToolRegistry(options)` 函数，供子 Agent 使用（不走 provider 聚合）
- [x] 6.4 更新现有 tools 测试：适配 `createToolRegistry` 从同步变为异步

## 7. Runtime 和 Gateway 集成

- [x] 7.1 更新 `src/agent/runtime.ts`：`createAgentRuntime` 接收 `ToolRegistry`（已构建好）而非自己内部创建，`buildSystemPrompt` 接收 MCP instructions 参数
- [x] 7.2 更新 `src/cli/gateway.ts`：启动时从 config 构建 provider 数组（BuiltinProvider + McpProvider），调用 `createToolRegistry(providers)`，传给 createAgentRuntime
- [x] 7.3 更新 `src/cli/gateway.ts`：在 gateway 关闭时调用 registry.shutdown() 清理 MCP 连接
- [x] 7.4 更新 `buildSystemPrompt`：在 Tool Guidelines 段之后注入 MCP server instructions

## 8. 验证

- [x] 8.1 运行 `bun run typecheck` 确保无类型错误
- [x] 8.2 运行 `bun test` 确保现有测试通过
- [ ] 8.3 启动 gateway，验证无 MCP 配置时工具注册表正常工作（bash + dispatch_agent）
- [ ] 8.4 配置一个 stdio MCP server（如 @modelcontextprotocol/server-filesystem），验证工具发现和调用
