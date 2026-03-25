## MODIFIED Requirements

### Requirement: 配置文件读写

系统 SHALL 使用 `~/.woclaw/woclaw.json` 作为用户配置文件，支持 JSON 格式读写。配置 schema 使用 `agents` 块（替换原 `agent`）定义各角色的模型和 provider 绑定。

#### Scenario: 读取已有配置（新结构）

- **WHEN** 配置文件包含 `{"agents": {"master": {"model": "claude-3-7-sonnet-20250219", "provider": "anthropic"}}}`
- **THEN** `config.agents.master.model` 返回 `"claude-3-7-sonnet-20250219"`
- **AND** `config.agents.master.provider` 返回 `"anthropic"`

#### Scenario: 旧配置兼容迁移

- **WHEN** 配置文件包含旧结构 `{"agent": {"model": "gpt-4o"}}` 且不含 `agents`
- **THEN** 系统自动将其映射为 `agents.default.model = "gpt-4o"`
- **AND** 系统正常启动，不报错

#### Scenario: 配置文件不存在

- **WHEN** `~/.woclaw/woclaw.json` 不存在
- **THEN** 系统使用默认配置值（`agents.master` 使用默认模型和 provider）
- **AND** 不自动创建空配置文件

#### Scenario: 写入配置

- **WHEN** 调用 `config.set("agents.master.model", "claude-3-7-sonnet-20250219")`
- **THEN** 系统将值写入 `~/.woclaw/woclaw.json`
- **AND** 如果文件或目录不存在，自动创建

### Requirement: 多 Provider 路由

系统 SHALL 支持通过 provider id 为不同 agent 角色指定不同的 LLM provider，`providers` 数组中每个条目 SHALL 有唯一 id。

#### Scenario: 按 id 查找 provider

- **WHEN** `agents.master.provider` 为 `"anthropic"`
- **AND** `providers` 数组中存在 `{"id": "anthropic", ...}`
- **THEN** Master Agent 使用该 provider 配置

#### Scenario: provider id 不存在时 fallback

- **WHEN** `agents.browser.provider` 为 `"nonexistent"`
- **AND** `providers` 数组中无该 id
- **THEN** 系统 fallback 使用 `providers[0]`
- **AND** 打印警告日志

#### Scenario: 未指定 provider 时使用第一个

- **WHEN** `agents.default` 未设置 `provider` 字段
- **THEN** 系统使用 `providers[0]` 作为该角色的 provider

### Requirement: 配置分层合并

系统 SHALL 按优先级合并三层配置：默认值 < 用户配置文件 < CLI 参数。

#### Scenario: 默认值被用户配置覆盖

- **WHEN** 默认端口为 10045 且用户配置 `{"gateway": {"port": 3000}}`
- **THEN** 最终配置的 `gateway.port` 为 3000

#### Scenario: CLI 参数优先级最高

- **WHEN** 用户配置 `gateway.port` 为 3000 且 CLI 传入 `--port 8080`
- **THEN** 最终配置的 `gateway.port` 为 8080

### Requirement: 配置 Schema 校验

系统 SHALL 使用 zod 定义配置 schema，在加载时校验配置合法性。

#### Scenario: 合法配置

- **WHEN** 配置文件包含符合 schema 的值
- **THEN** 配置正常加载

#### Scenario: 非法配置值

- **WHEN** 配置文件包含非法值（如 `{"gateway": {"port": "abc"}}`）
- **THEN** 系统输出校验错误信息并使用默认值
