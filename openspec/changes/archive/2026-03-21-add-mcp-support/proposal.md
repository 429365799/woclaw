## Why

当前 woclaw agent 只有两个硬编码的内建工具（bash、dispatch_agent），无法连接外部工具生态。MCP（Model Context Protocol）已成为 AI agent 连接外部工具的事实标准（Claude Desktop、Cursor、Cline 等均支持）。添加 MCP Client 支持可以让 woclaw 直接复用已有的数百个 MCP server，大幅扩展 agent 能力范围。

## What Changes

- 新增 MCP Client 模块：连接外部 MCP server，发现并代理其工具
- 新增 ToolProvider 抽象层：将当前硬编码的工具注册重构为可扩展的 provider 聚合模式
- 新增 `mcpServers` 配置块：声明式配置 MCP server 连接（支持 stdio 和 HTTP/SSE 两种传输方式）
- **BREAKING**: `createToolRegistry` 签名变更，从同步改为异步，接受 `ToolProvider[]` 参数
- MCP 工具使用 `mcp_{serverName}_{toolName}` 命名空间，避免与内建工具冲突
- MCP server 的 instructions 注入到 agent system prompt
- 新增 `@modelcontextprotocol/client` 依赖

## Capabilities

### New Capabilities
- `mcp-client`: MCP Client 连接管理、工具发现、工具调用代理、生命周期管理
- `tool-provider`: ToolProvider 接口抽象、BuiltinProvider 封装、ToolRegistry 聚合重构

### Modified Capabilities
- `agent-runtime`: 内置工具 requirement 变更——工具来源从硬编码扩展为 provider 聚合；system prompt 新增 MCP server instructions 段
- `config-system`: 配置 schema 新增 `mcpServers` 块

## Impact

- **代码**: `src/agent/tools/index.ts` 重构（breaking change on internal API）、`src/agent/runtime.ts` 适配、`src/cli/gateway.ts` 启动流程变更
- **新目录**: `src/mcp/` — MCP client 管理模块
- **新文件**: `src/agent/tools/provider.ts`、`src/agent/tools/builtin-provider.ts`
- **依赖**: 新增 `@modelcontextprotocol/client`（peer dep zod 已有）
- **配置**: `~/.woclaw/woclaw.json` 新增 `mcpServers` 可选字段（向后兼容）
- **测试**: 现有 tools 测试需适配新的 registry 创建方式
