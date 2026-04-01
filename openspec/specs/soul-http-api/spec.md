## Purpose

WebChat 提供 HTTP API 用于读写 workspace 下的 SOUL.md 文件（Agent 身份设定），以及前端 UI 编辑界面，让用户可以在 WebChat 中查看和配置 system prompt。

## Requirements

### Requirement: SOUL.md 读取 API

系统 SHALL 提供 HTTP GET `/api/soul` 接口，返回当前 workspace 下 SOUL.md 文件的内容。

#### Scenario: SOUL.md 存在

- **WHEN** 客户端发送 GET `/api/soul`
- **AND** workspace 目录下存在 SOUL.md 文件
- **THEN** 返回 200 JSON `{ content: "<文件内容>", exists: true }`

#### Scenario: SOUL.md 不存在

- **WHEN** 客户端发送 GET `/api/soul`
- **AND** workspace 目录下不存在 SOUL.md 文件
- **THEN** 返回 200 JSON `{ content: "", exists: false }`

### Requirement: SOUL.md 写入 API

系统 SHALL 提供 HTTP PUT `/api/soul` 接口，将请求体中的内容写入 workspace 下的 SOUL.md 文件。

#### Scenario: 写入成功

- **WHEN** 客户端发送 PUT `/api/soul`，body 为 JSON `{ content: "<新内容>" }`
- **THEN** 系统将内容写入 `<workspace>/SOUL.md`
- **AND** 返回 200 JSON `{ ok: true }`
- **AND** 下一次 Agent 调用 buildSystemPrompt 时读取到新内容

#### Scenario: 缺少 content 字段

- **WHEN** 客户端发送 PUT `/api/soul`，body JSON 中缺少 `content` 字段
- **THEN** 返回 400 JSON `{ error: "content is required" }`

#### Scenario: 非法 HTTP 方法

- **WHEN** 客户端发送非 GET/PUT 方法到 `/api/soul`
- **THEN** 返回 405 Method Not Allowed

### Requirement: WebChat System Prompt 编辑 UI

系统 SHALL 在 WebChat 侧边栏提供「System」入口，允许用户查看和编辑 SOUL.md 内容。

#### Scenario: 打开 System 编辑界面

- **WHEN** 用户点击侧边栏的「System」入口
- **THEN** 弹出 Modal 窗口
- **AND** Modal 中的 textarea 加载并显示当前 SOUL.md 内容（通过 GET `/api/soul`）

#### Scenario: 保存修改

- **WHEN** 用户在 Modal textarea 中编辑内容并点击 Save
- **THEN** 前端调用 PUT `/api/soul` 保存内容
- **AND** 保存成功后 Modal 关闭

#### Scenario: SOUL.md 不存在时

- **WHEN** 用户打开 System 编辑界面
- **AND** SOUL.md 尚不存在
- **THEN** textarea 显示为空
- **AND** 用户输入内容并保存后创建 SOUL.md 文件
