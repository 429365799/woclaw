## ADDED Requirements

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

## MODIFIED Requirements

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
