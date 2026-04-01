## ADDED Requirements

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

### Requirement: 会话历史侧边栏

系统 SHALL 在 WebChat 页面左侧提供会话历史侧边栏，列出所有 session，支持点击切换。

#### Scenario: 侧边栏显示所有会话

- **WHEN** 用户打开 WebChat 并已有多个 session
- **THEN** 侧边栏列出所有 session，每条显示 title 和 createdAt 相对时间
- **AND** 当前活跃 session 高亮显示

#### Scenario: 点击切换会话

- **WHEN** 用户点击侧边栏中非活跃的 session
- **THEN** 主聊天区切换为该 session 的消息内容
- **AND** 侧边栏高亮更新为被点击的 session
- **AND** 输入区的 token 计数器切换为该 session 的累计值

#### Scenario: 切换时保留后台 streaming

- **WHEN** 当前 session 正在接收 Agent 流式响应，用户切换到另一个 session
- **THEN** 后台继续接收 delta 并缓存到对应 session 的状态中
- **AND** 侧边栏中该 session 显示「streaming」状态指示器
- **AND** 切回该 session 时恢复完整的消息内容（包括切走期间收到的 delta）

### Requirement: 中断 Agent 执行

系统 SHALL 提供 Stop 按钮，允许用户中断正在执行的 Agent。

#### Scenario: 显示 Stop 按钮

- **WHEN** Agent 正在处理请求（已发送 `chat.send`，尚未收到 `chat.done`）
- **THEN** 输入区的 Send 按钮变为 Stop 按钮

#### Scenario: 点击 Stop 中断 Agent

- **WHEN** 用户点击 Stop 按钮
- **THEN** 前端发送 `chat.abort` 消息（携带当前 sessionId）
- **AND** Agent 中断执行，前端收到 `chat.done`（reason: "aborted"）
- **AND** Stop 按钮恢复为 Send 按钮

### Requirement: Token 用量显示

系统 SHALL 在输入区旁显示当前 session 的累计 token 用量。

#### Scenario: 显示 token 计数

- **WHEN** Agent 完成一次 LLM 调用后推送 `chat.usage` 事件
- **THEN** 前端将 inputTokens 和 outputTokens 累加到当前 session 的 token 计数
- **AND** 在输入区以 `tokens: <total>` 格式显示（total = 所有 inputTokens + outputTokens 之和）
- **AND** 超过 1000 时显示为 `x.xk` 格式

#### Scenario: 切换 session 时 token 计数跟随

- **WHEN** 用户切换到另一个 session
- **THEN** token 计数器显示该 session 的累计值

### Requirement: Session Title

系统 SHALL 为每个 session 维护 title 字段，用于在侧边栏标识会话。

#### Scenario: 自动设置 title

- **WHEN** 某 session 首次收到 user 消息（通过 `chat.send`）
- **AND** 该 session 尚无 title
- **THEN** 系统自动将该消息的前 50 字符设为 title

#### Scenario: session.list 返回 title

- **WHEN** 前端调用 `session.list`
- **THEN** 返回的每个 session 对象包含 `title` 字段（可能为 null）

### Requirement: WebChat 基础 UI

系统 SHALL 提供简洁可用的聊天界面，包含左侧会话历史侧边栏、右侧消息列表、输入框、Send/Stop 按钮和 token 用量显示。

#### Scenario: 页面布局

- **WHEN** 用户打开 WebChat
- **THEN** 页面左侧显示会话历史侧边栏（含 New Chat 按钮和 session 列表）
- **AND** 右侧显示顶部标题栏、中间消息列表（可滚动）、底部输入区域（含 Send/Stop 按钮和 token 计数）
- **AND** 界面支持深色/浅色主题

#### Scenario: Markdown 渲染

- **WHEN** Agent 响应包含 markdown 格式文本
- **THEN** WebChat 将 markdown 渲染为 HTML（标题、代码块、列表等）

#### Scenario: Mermaid 代码块渲染为图表

- **WHEN** Agent 响应包含 ` ```mermaid ` 代码块
- **THEN** WebChat 将 mermaid 代码块渲染为 SVG 图表

#### Scenario: 新建对话

- **WHEN** 用户点击侧边栏的 "New Chat" 按钮
- **THEN** WebChat 创建新 Session
- **AND** 主聊天区切换为新空 Session
- **AND** 旧 Session 保留在侧边栏列表中

#### Scenario: 侧边栏 System 入口

- **WHEN** 用户打开 WebChat
- **THEN** 侧边栏底部显示「System」入口（与 Skills 入口并列）
- **AND** 点击后弹出 System Prompt 编辑 Modal

### Requirement: Mermaid 图表渲染

系统 SHALL 在 WebChat 前端支持将 Mermaid 代码块渲染为 SVG 图表。

#### Scenario: 渲染 mermaid 代码块

- **WHEN** Agent 响应包含 ` ```mermaid ` 代码块
- **AND** `chat.done` 事件触发后 Markdown 渲染完成
- **THEN** WebChat 将对应的 `<code class="language-mermaid">` 元素转换为 SVG 图表
- **AND** 图表使用深色主题以匹配 WebChat UI 风格

#### Scenario: mermaid 渲染失败回退

- **WHEN** mermaid 代码块内容语法错误导致渲染失败
- **THEN** 保留原始代码块显示（不破坏页面）
- **AND** 用户仍可看到 mermaid 源码

#### Scenario: streaming 阶段不触发 mermaid 渲染

- **WHEN** Agent 正在流式输出包含 mermaid 代码的响应
- **THEN** streaming 阶段仅以纯文本形式展示
- **AND** 仅在 `chat.done` 后进行 Markdown + Mermaid 渲染

#### Scenario: 多个 mermaid 代码块

- **WHEN** Agent 响应包含多个 mermaid 代码块
- **THEN** 每个代码块独立渲染为 SVG 图表

### Requirement: Soul HTTP 路由集成

系统 SHALL 在 WebChat Channel 的 HTTP 服务中集成 Soul HTTP API 路由。

#### Scenario: 路由到 Soul API

- **WHEN** HTTP 请求路径匹配 `/api/soul`
- **THEN** WebChat Channel 将请求委托给 soul-http handler 处理
- **AND** 返回对应的响应
