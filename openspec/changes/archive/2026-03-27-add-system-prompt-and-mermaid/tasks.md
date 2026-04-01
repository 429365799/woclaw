## 1. Session channel 字段

- [x] 1.1 在 `src/gateway/session.ts` 的 `Session` 接口和 `CreateSessionOptions` 中新增可选 `channel?: string` 字段
- [x] 1.2 在 `src/gateway/router.ts` 的 `session.create` handler 中传入 `channel: "webchat"`
- [x] 1.3 在 `src/channels/bridge.ts` 的 `sessionIdFor` 中从 compositeKey 提取 channel 名称并传入 `createSession`

## 2. buildSystemPrompt 渠道感知

- [x] 2.1 修改 `src/agent/runtime.ts` 的 `buildSystemPrompt` 签名，新增 `channel?: string` 参数
- [x] 2.2 在 `buildSystemPrompt` 末尾根据 channel 值注入客户端能力描述段（webchat → Mermaid 支持；telegram → 纯文本偏好）
- [x] 2.3 修改 `run()` 方法调用 `buildSystemPrompt` 时传入 `session.channel`

## 3. SOUL.md HTTP API

- [x] 3.1 新建 `src/channels/webchat/soul-http.ts`，实现 `handleSoulHttp(req)` 函数（GET/PUT `/api/soul`）
- [x] 3.2 在 `src/channels/webchat/channel.ts` 的 fetch handler 中集成 `handleSoulHttp` 路由

## 4. WebChat System 编辑 UI

- [x] 4.1 在 `index.html` 侧边栏底部新增「System」入口按钮（与 Skills 并列）
- [x] 4.2 实现 System Modal（textarea + Save + Close），复用 Skills Modal 样式模式
- [x] 4.3 Modal 打开时调用 GET `/api/soul` 加载内容，Save 时调用 PUT `/api/soul` 保存

## 5. WebChat Mermaid 渲染

- [x] 5.1 在 `index.html` 引入 mermaid@11 CDN 脚本，初始化 mermaid（startOnLoad: false, theme: dark）
- [x] 5.2 实现 `renderMermaidBlocks(container)` 函数，遍历 `code.language-mermaid` 并调用 `mermaid.render()` 替换为 SVG
- [x] 5.3 在 `chat.done` 处理中，`marked.parse()` 之后调用 `renderMermaidBlocks`
- [x] 5.4 添加 `.mermaid-diagram` CSS 样式（深色背景、圆角、overflow 处理）
