## Context

WebChat 目前是单会话心态：`New Chat` 清空 DOM + 创建新 session，旧会话在前端彻底丢失（服务端 session 仍在内存中）。前端没有 Stop 按钮（虽然后端 `chat.abort` 协议已完整）。Model adapter 不捕获 API usage，前端无法展示 token 用量。

所有改动需保持在单文件 `index.html` 内，不引入前端框架。Session 不做持久化。

## Goals / Non-Goals

**Goals:**

- 在 WebChat 左侧增加侧边栏，列出所有 session，可点击切换
- 切换 session 时，后台仍继续接收 streaming delta（不 abort）
- 新增 Stop 按钮，发送 `chat.abort` 中断当前 Agent
- Session 增加 `title` 字段，首次 `chat.send` 时从 user 消息自动填入
- Model adapter 捕获 API 返回的 token usage，通过 WS 事件推送到前端
- 输入区旁显示当前 session 累计 token 用量

**Non-Goals:**

- Session 持久化 / 数据库存储
- 多标签页 / 多设备同步
- 前端框架（React / Vue）引入
- Session 删除 / 编辑 title
- 页面刷新后恢复会话（Gateway 内存存活期内不保证 UI 恢复）

## Decisions

### D1: 前端 session 状态管理 — JS Map + DOM 快照

每个 session 在前端维护一份 `SessionState`：

```javascript
const sessions = new Map(); // sessionId → SessionState
// SessionState: { title, createdAt, messagesHTML, tokens, isStreaming, pendingChunks[] }
```

切换时 detach 当前 `messagesEl.innerHTML`，存入 map；attach 目标的 HTML。流式进行中切走时，delta 写入 `pendingChunks`，切回时 replay。

**备选**: 用 `session.history` 从服务端拉取 — 但服务端 `ChatMessage[]` 格式与前端渲染的 DOM（thinking blocks、tool blocks、streaming 样式）对不上，需要复杂的 replay 逻辑。客户端自己攒最简洁。

### D2: 后台继续收 delta — 按 sessionId 路由 onmessage

Router / Bridge 推送事件**已经带 `sessionId`**（如 `chat.stream` 的 params.sessionId）。前端 `ws.onmessage` 改为检查事件里的 `sessionId`：

- 如果是 activeSession → 直接操作可见 DOM
- 如果不是 → 写入对应 `SessionState.pendingChunks`，更新侧边栏状态指示器

### D3: Stop 按钮 — 复用现有 chat.abort 协议

后端 `router.ts` 已处理 `Methods.CHAT_ABORT`。前端只需：

- 发送中时 Send 按钮变为 Stop 按钮
- 点击 Stop 发送 `{ method: 'chat.abort', params: { sessionId } }`
- 收到 `chat.done` 后恢复 Send

### D4: Session title — 服务端 Session 模型扩展

在 `session.ts` 的 `Session` 接口增加 `title?: string`。首次对某 session 执行 `appendHistory` 写入 user 消息时，自动将消息前 50 字符设为 title。`session.list` 在返回中包含 `title` 字段。

**备选**: 纯客户端记 title — 但 `session.list` 协议已存在，让服务端返回 title 更统一，且 Telegram 等其他 channel 也能受益。

### D5: Token usage 数据管线

新增一条从 adapter 到前端的 usage 数据通道：

```
ModelAdapter         →  RuntimeChunk       →  WS Protocol          →  Frontend
StreamChunk.usage       RuntimeChunk.usage     Methods.CHAT_USAGE      更新 token 计数
```

1. **`StreamChunk`** 新增 `| { type: "usage"; inputTokens: number; outputTokens: number }`
2. **OpenAI adapter** — 请求 body 加 `stream_options: { include_usage: true }`，解析 `[DONE]` 前的 usage chunk
3. **Anthropic adapter** — 从 `message_start` 的 `message.usage.input_tokens` + `message_delta` 的 `usage.output_tokens` 累计
4. **`RuntimeChunk`** 同步新增 usage 类型
5. **`protocol.ts`** 新增 `CHAT_USAGE: "chat.usage"`
6. **`router.ts` / `bridge.ts`** 遇到 usage chunk 时转发为 `chat.usage` 事件
7. **前端** 累加到 `SessionState.tokens`，显示在输入区

### D6: 侧边栏布局

```
┌──────────────┬────────────────────────────────────┐
│  sidebar     │  main                              │
│  220px fixed │  flex: 1                           │
│              │                                    │
│ [+ New Chat] │  header (title + status + ...)     │
│              │  messages (flex: 1, overflow-y)     │
│  ● 当前对话  │                                    │
│    3min ago  │                                    │
│  ○ 早期调研  │                                    │
│    12min ago │  input-area                        │
│              │  [textarea] [Send/Stop]            │
│              │             tokens: 12.5k          │
└──────────────┴────────────────────────────────────┘
```

`body` 从纵向 flex 改为横向 flex。`New Chat` 按钮从 header 移到侧边栏顶部。侧边栏中活跃会话加粗 + ● 标记；正在 streaming 的非活跃会话显示旋转指示器。

## Risks / Trade-offs

- **[DOM 快照不完美]** `innerHTML` 快照丢失事件监听器（如 collapsible block 的 toggle）→ 切回后需要重新绑定 click 事件，或使用事件代理（event delegation）
- **[单文件膨胀]** 加入侧边栏 + session 管理后 index.html 会显著变大 → 可接受，后续可考虑拆分
- **[Gateway 重启丢状态]** 进程重启后所有 session 消失，侧边栏变空 → 符合当前非持久化定位，后续可加存储
- **[Usage 精度]** 不同 provider 返回 usage 的时机和格式不一致 → 统一为 inputTokens + outputTokens，忽略 cached/reasoning 等细分字段
