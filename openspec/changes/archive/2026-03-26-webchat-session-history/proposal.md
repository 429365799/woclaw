## Why

WebChat 当前「New Chat」会丢弃整个对话界面，用户无法回到之前的会话。同时缺少中断正在执行的 Agent 的按钮，以及对话上下文 token 用量的可见性。需要为 WebChat 增加会话历史侧边栏、中断按钮和 token 用量显示。

## What Changes

- 在 WebChat 左侧增加会话历史侧边栏，列出所有 session，可切换
- 「New Chat」改为创建新 session 并把旧 session 放入侧边栏，而非丢弃
- 切换 session 时保留后台 streaming（不 abort），返回时恢复状态
- 新增「Stop」按钮，发送 `chat.abort` 中断当前 Agent 执行
- Session 新增 `title` 字段（取首条 user 消息截断），`session.list` 返回 title
- Model adapter 层捕获 API usage（input/output tokens），通过新的 `chat.usage` 事件推送到前端
- 输入区显示当前会话累计 token 用量
- 所有改动保持单文件 HTML，不引入前端框架
- Session 不做持久化，仅进程内存

## Capabilities

### New Capabilities

_无新增独立 capability_

### Modified Capabilities

- `webchat-channel`: 新增侧边栏布局、会话切换、Stop 按钮、token 用量显示、session title
- `agent-runtime`: adapter 层新增 usage chunk 类型，将 API 返回的 token 用量透传到调用方

## Impact

- `src/channels/webchat/index.html` — 大幅修改：侧边栏、session 状态管理、Stop 按钮、token 显示
- `src/agent/models.ts` — StreamChunk 新增 `usage` 类型；OpenAI/Anthropic adapter 解析 usage
- `src/agent/runtime.ts` — RuntimeChunk 新增 `usage` 类型并透传
- `src/gateway/protocol.ts` — 新增 `CHAT_USAGE` method
- `src/gateway/router.ts` — 转发 usage chunk
- `src/gateway/session.ts` — Session 增加 `title` 字段，createSession/chat.send 自动设置
- `src/channels/bridge.ts` — 转发 usage 事件
