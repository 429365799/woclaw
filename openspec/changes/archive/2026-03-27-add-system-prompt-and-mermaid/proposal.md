## Why

用户无法在 WebChat 界面直接查看和编辑 Agent 的身份设定（SOUL.md），只能手动去文件系统修改。同时，Agent 回复不区分客户端渲染能力——在 WebChat 中无法利用 Mermaid 等图表能力，在 Telegram 中又可能输出客户端无法渲染的格式。需要让 system prompt 可配置、并让 Agent 感知当前 channel 的渲染能力。

## What Changes

- WebChat 侧边栏新增「System」入口，弹出 Modal 可查看和编辑 SOUL.md 内容
- 新增 HTTP API（GET/PUT `/api/soul`）读写 workspace 下的 SOUL.md
- Session 新增 `channel` 字段，标识来源渠道（`webchat` / `telegram` / `cli`）
- `buildSystemPrompt` 接受 `channel` 参数，根据渠道注入客户端能力描述
- WebChat channel 注入 Mermaid 偏好规则；Telegram channel 注入纯文本偏好
- WebChat 前端引入 mermaid.js CDN，在消息渲染完成后将 `language-mermaid` 代码块转为 SVG 图表

## Capabilities

### New Capabilities

- `soul-http-api`: WebChat 提供 HTTP API 用于读写 SOUL.md，以及前端 UI 编辑界面

### Modified Capabilities

- `webchat-channel`: 新增 Mermaid 图表渲染能力、新增 System Prompt 编辑 UI 入口
- `agent-runtime`: buildSystemPrompt 支持 channel 参数，根据渠道注入客户端能力上下文
- `channel-adapter`: Session 接口新增 channel 字段，Bridge 创建 session 时传入 channel 标识

## Impact

- `src/gateway/session.ts` — Session 接口和 createSession 签名变更
- `src/gateway/router.ts` — 创建 session 时传入 channel
- `src/channels/bridge.ts` — bridge 创建 session 时传入 channel
- `src/agent/runtime.ts` — buildSystemPrompt 签名和逻辑变更
- `src/channels/webchat/channel.ts` — 新增路由处理
- `src/channels/webchat/index.html` — 引入 mermaid.js、新增 System 编辑 UI
- 新文件 `src/channels/webchat/soul-http.ts` — SOUL.md HTTP API
- 外部依赖：mermaid.js CDN（前端运行时，无构建依赖）
