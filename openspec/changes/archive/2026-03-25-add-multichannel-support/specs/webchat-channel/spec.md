## MODIFIED Requirements

### Requirement: WebChat 静态页面服务

系统 SHALL 通过 WebChat Channel 在 Gateway 的 HTTP 服务根路径 `/` 提供 WebChat 静态页面。WebChat Channel 实现 Channel 接口，通过 ChannelManager 启动。

#### Scenario: 访问 WebChat 页面

- **WHEN** 用户在浏览器访问 `http://localhost:10045/`
- **THEN** 服务器返回 WebChat HTML 页面
- **AND** 页面包含 WebSocket 连接和聊天界面

#### Scenario: WebChat Channel 禁用时

- **WHEN** 配置 `channels.webchat.enabled` 为 `false`
- **THEN** HTTP 根路径不再提供 WebChat 页面
- **AND** WebSocket 端点 `/ws` 不再接受连接

### Requirement: WebChat 消息交互

系统 SHALL 支持通过 WebChat 页面与 Agent 进行对话交互。WebChat Channel 内部保留现有 WebSocket 消息协议和路由逻辑。

#### Scenario: 发送消息

- **WHEN** 用户在 WebChat 输入框中输入文本并点击发送
- **THEN** 页面通过 WebSocket 发送 `chat.send` 消息
- **AND** Agent 的流式响应实时显示在聊天区域

#### Scenario: 显示流式响应

- **WHEN** Agent 通过 `chat.stream` 推送 delta
- **THEN** WebChat 将每个 delta 追加到当前响应消息中，实时更新显示

#### Scenario: 显示工具调用状态

- **WHEN** Agent 执行工具调用
- **THEN** WebChat 显示工具调用的名称和状态（进行中 / 完成）

### Requirement: WebChat 基础 UI

系统 SHALL 提供简洁可用的聊天界面，包含消息列表、输入框和发送按钮。

#### Scenario: 页面布局

- **WHEN** 用户打开 WebChat
- **THEN** 页面显示顶部标题栏、中间消息列表（可滚动）、底部输入区域
- **AND** 界面支持深色/浅色主题

#### Scenario: Markdown 渲染

- **WHEN** Agent 响应包含 markdown 格式文本
- **THEN** WebChat 将 markdown 渲染为 HTML（标题、代码块、列表等）

#### Scenario: 新建对话

- **WHEN** 用户点击 "新对话" 按钮
- **THEN** WebChat 创建新 Session 并清空消息列表
