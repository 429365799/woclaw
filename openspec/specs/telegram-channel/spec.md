## Purpose

Telegram Channel 通过 grammY 将 Telegram Bot 长轮询接入 Gateway：解析配置中的 bot token 与白名单，把用户消息经 ChannelBridge 交给 Agent，并将响应（含长文本分片与 typing 指示）发回 Telegram，同时提供 `/start`、`/reset` 等命令与优雅停止行为。

## Requirements

### Requirement: Telegram Bot 连接

系统 SHALL 通过 grammY 框架创建 Telegram Bot 实例，使用长轮询模式接收消息。

#### Scenario: Bot 正常启动

- **WHEN** Telegram Channel 启动且 `botToken` 配置合法
- **THEN** Bot 连接到 Telegram API 并开始长轮询
- **AND** 日志输出 Bot 用户名和启动状态

#### Scenario: Bot Token 无效

- **WHEN** Telegram Channel 启动但 `botToken` 无效
- **THEN** Channel 启动失败并输出明确的错误信息
- **AND** 其他 Channel 不受影响

#### Scenario: Bot Token 使用 env 引用

- **WHEN** 配置 `botToken` 为 `"env:TELEGRAM_BOT_TOKEN"`
- **THEN** 系统从环境变量 `TELEGRAM_BOT_TOKEN` 读取实际 token

### Requirement: 用户鉴权

系统 SHALL 支持通过 `allowedUserIds` 和 `allowedChatIds` 限制允许交互的用户和聊天。

#### Scenario: 允许的用户发送消息

- **WHEN** `allowedUserIds` 包含用户 ID `12345`
- **AND** 用户 `12345` 发送消息
- **THEN** 消息正常处理

#### Scenario: 未允许的用户发送消息

- **WHEN** `allowedUserIds` 非空且不包含用户 ID `99999`
- **AND** 用户 `99999` 发送消息
- **THEN** 消息被忽略，不调用 Agent

#### Scenario: 未配置白名单时所有用户可用

- **WHEN** `allowedUserIds` 和 `allowedChatIds` 均为空或未配置
- **THEN** 所有用户的消息均正常处理

#### Scenario: 群聊 ID 白名单

- **WHEN** `allowedChatIds` 包含群聊 ID `-100123`
- **AND** 该群聊中有消息
- **THEN** 消息正常处理

### Requirement: 消息处理

系统 SHALL 将 Telegram 用户的文本消息传递给 Agent 并将响应发回。

#### Scenario: 处理文本消息

- **WHEN** 用户发送文本消息 "你好"
- **THEN** Channel 通过 bridge.chat() 将消息传递给 Agent
- **AND** Agent 的最终文本响应发送回用户

#### Scenario: 生成期间发送 typing 状态

- **WHEN** Agent 正在生成响应
- **THEN** Bot 定期发送 `sendChatAction("typing")` 保持输入指示器

#### Scenario: 工具调用不直接展示

- **WHEN** Agent 执行工具调用
- **THEN** 工具调用过程不发送给用户（仅在 verbose 模式下写日志）
- **AND** 仅最终文本响应发送给用户

### Requirement: 消息分片发送

系统 SHALL 将超过 Telegram 单条消息长度限制（4096 字符）的响应自动分片发送。

#### Scenario: 短响应单条发送

- **WHEN** Agent 响应文本长度不超过 4096 字符
- **THEN** 以单条消息发送

#### Scenario: 长响应自动分片

- **WHEN** Agent 响应文本长度超过 4096 字符
- **THEN** 文本按不超过 4096 字符分片
- **AND** 每片按顺序逐条发送

#### Scenario: 分片在自然断点处切分

- **WHEN** 文本需要分片
- **THEN** 优先在换行符处切分，避免截断单词或代码块

### Requirement: Bot 命令

系统 SHALL 响应 `/start` 和 `/reset` Telegram 命令。

#### Scenario: /start 命令

- **WHEN** 用户发送 `/start`
- **THEN** Bot 回复一条简短的欢迎与使用说明

#### Scenario: /reset 命令

- **WHEN** 用户发送 `/reset`
- **THEN** Bot 重置该用户的 Session 历史
- **AND** 回复确认消息

### Requirement: Telegram Channel 优雅停止

系统 SHALL 在收到停止信号时优雅关闭 Telegram 长轮询。

#### Scenario: 停止 Bot

- **WHEN** ChannelManager 调用 `stop()`
- **THEN** Bot 停止长轮询
- **AND** 当前正在进行的 Agent 调用收到 abort 信号
