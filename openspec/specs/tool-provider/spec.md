## ADDED Requirements

### Requirement: ToolProvider 接口

系统 SHALL 定义 ToolProvider 接口，作为工具来源的统一抽象。每个 ToolProvider 实例代表一组工具的来源。

#### Scenario: Provider 提供工具定义和执行函数

- **WHEN** 系统调用 ToolProvider 的 `getTools()` 方法
- **THEN** 返回 ToolEntry 数组，每个条目包含 `definition`（工具定义）和 `execute`（执行函数）

#### Scenario: Provider 可选的生命周期方法

- **WHEN** ToolProvider 实现了 `init()` 方法
- **THEN** 系统在使用该 provider 前调用 `init()` 完成初始化（如建立连接）
- **AND** 系统在关闭时调用 `shutdown()` 完成清理

#### Scenario: Provider 未实现生命周期方法

- **WHEN** ToolProvider 未实现 `init()` 和 `shutdown()`
- **THEN** 系统跳过生命周期调用，直接使用 `getTools()`

### Requirement: BuiltinProvider

系统 SHALL 提供 BuiltinProvider，将现有的内建工具（bash、dispatch_agent）包装为 ToolProvider 实现。

#### Scenario: Master 模式的 BuiltinProvider

- **WHEN** 以 `mode: "master"` 创建 BuiltinProvider
- **THEN** `getTools()` 返回 bash 工具和 dispatch_agent 工具

#### Scenario: Sub-agent 模式的 BuiltinProvider

- **WHEN** 以 `mode: "sub-agent"` 和 `allowedCommands: ["agent-browser"]` 创建 BuiltinProvider
- **THEN** `getTools()` 仅返回带命令白名单的 bash 工具
- **AND** 不包含 dispatch_agent

### Requirement: ToolRegistry Provider 聚合

系统 SHALL 将 `createToolRegistry` 重构为接收 `ToolProvider[]` 参数的异步函数，聚合所有 provider 的工具。

#### Scenario: 从多个 provider 聚合工具

- **WHEN** 传入 `[builtinProvider, mcpProviderA, mcpProviderB]`
- **THEN** ToolRegistry 的 `definitions` 包含所有 provider 的工具定义
- **AND** `execute(name, args)` 能正确路由到对应 provider 的执行函数

#### Scenario: 初始化所有 provider

- **WHEN** 调用 `createToolRegistry(providers)`
- **THEN** 系统依次调用每个 provider 的 `init()` 方法（如存在）
- **AND** 所有 init 完成后再聚合工具

#### Scenario: 关闭所有 provider

- **WHEN** 调用 ToolRegistry 的 `shutdown()` 方法
- **THEN** 系统依次调用每个 provider 的 `shutdown()` 方法（如存在）

#### Scenario: 工具名称不存在

- **WHEN** 调用 `execute("nonexistent_tool", {})`
- **THEN** 返回 `Error: unknown tool "nonexistent_tool"`
