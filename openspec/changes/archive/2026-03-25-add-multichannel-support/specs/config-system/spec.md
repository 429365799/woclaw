## ADDED Requirements

### Requirement: channels 配置段

系统 SHALL 在配置中支持顶层 `channels` 段，按渠道名声明各渠道的配置参数。

#### Scenario: 配置 webchat 渠道

- **WHEN** 配置文件包含 `{"channels": {"webchat": {"enabled": true}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.webchat.enabled` 返回 `true`

#### Scenario: 配置 telegram 渠道

- **WHEN** 配置文件包含 `{"channels": {"telegram": {"enabled": true, "botToken": "env:TELEGRAM_BOT_TOKEN"}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.telegram.botToken` 返回 `"env:TELEGRAM_BOT_TOKEN"`

#### Scenario: channels 段省略时默认值

- **WHEN** 配置文件不包含 `channels` 段
- **THEN** 系统默认 webchat 已启用、telegram 未启用
- **AND** 行为与变更前完全一致

#### Scenario: 显式禁用某渠道

- **WHEN** 配置 `{"channels": {"webchat": {"enabled": false}}}`
- **THEN** Gateway 启动时不启动 WebChat Channel

#### Scenario: telegram 配置 allowedUserIds

- **WHEN** 配置 `{"channels": {"telegram": {"botToken": "...", "allowedUserIds": [12345, 67890]}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.telegram.allowedUserIds` 为 `[12345, 67890]`

#### Scenario: telegram 配置 allowedChatIds

- **WHEN** 配置 `{"channels": {"telegram": {"botToken": "...", "allowedChatIds": [-100123]}}}`
- **THEN** schema 校验通过
- **AND** `config.channels.telegram.allowedChatIds` 为 `[-100123]`

#### Scenario: telegram 缺少 botToken

- **WHEN** 配置 `{"channels": {"telegram": {"enabled": true}}}`
- **THEN** schema 校验失败，提示 `botToken` 为必需字段

### Requirement: 统一 Secret 解析

系统 SHALL 提供 `resolveSecret` 函数（泛化自 `resolveApiKey`），支持 `env:VAR_NAME` 语法从环境变量读取密钥值。所有密钥类字段（provider apiKey、telegram botToken 等）MUST 使用此函数解析。

#### Scenario: env 引用解析

- **WHEN** 配置值为 `"env:MY_SECRET"`
- **AND** 环境变量 `MY_SECRET` 值为 `"abc123"`
- **THEN** `resolveSecret("env:MY_SECRET")` 返回 `"abc123"`

#### Scenario: env 引用变量未设置

- **WHEN** 配置值为 `"env:MISSING_VAR"`
- **AND** 环境变量 `MISSING_VAR` 未设置
- **THEN** `resolveSecret` 抛出错误，提示变量未设置

#### Scenario: 明文值直接返回

- **WHEN** 配置值为 `"plain-text-token"`
- **THEN** `resolveSecret("plain-text-token")` 返回 `"plain-text-token"`
