## ADDED Requirements

### Requirement: 配置文件读写

系统 SHALL 使用 `~/.woclaw/woclaw.json` 作为用户配置文件，支持 JSON 格式读写。

#### Scenario: 读取已有配置

- **WHEN** 配置文件存在且包含 `{"agent": {"model": "openai/gpt-4o"}}`
- **THEN** `config.get("agent.model")` 返回 `"openai/gpt-4o"`

#### Scenario: 配置文件不存在

- **WHEN** `~/.woclaw/woclaw.json` 不存在
- **THEN** 系统使用默认配置值
- **AND** 不自动创建空配置文件

#### Scenario: 写入配置

- **WHEN** 调用 `config.set("agent.model", "anthropic/claude-sonnet-4-20250514")`
- **THEN** 系统将值写入 `~/.woclaw/woclaw.json`
- **AND** 如果文件或目录不存在，自动创建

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
