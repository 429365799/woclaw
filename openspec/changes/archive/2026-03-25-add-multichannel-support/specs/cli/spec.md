## MODIFIED Requirements

### Requirement: gateway 子命令

系统 SHALL 提供 `woclaw gateway` 子命令，用于启动 Gateway 服务并管理所有已启用 Channel。

#### Scenario: 启动 Gateway 默认配置

- **WHEN** 用户运行 `woclaw gateway`
- **THEN** 系统在默认端口 10045 启动 Gateway
- **AND** 输出 Gateway 运行状态（监听地址、端口）
- **AND** 输出已启用渠道列表（如 "Channels: webchat, telegram"）

#### Scenario: 启动 Gateway 自定义端口

- **WHEN** 用户运行 `woclaw gateway --port 3000`
- **THEN** 系统在端口 3000 启动 Gateway

#### Scenario: 启动 Gateway verbose 模式

- **WHEN** 用户运行 `woclaw gateway --verbose`
- **THEN** 系统启动 Gateway 并输出详细日志信息
- **AND** 各 Channel 的运行状态和消息事件均输出到日志
