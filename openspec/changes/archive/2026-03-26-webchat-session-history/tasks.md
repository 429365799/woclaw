## 1. Session Title（服务端）

- [x] 1.1 在 `src/gateway/session.ts` 的 `Session` 接口增加 `title?: string` 字段
- [x] 1.2 在 `appendHistory` 中，当 role 为 "user" 且 session.title 为空时，自动将消息前 50 字符设为 title
- [x] 1.3 在 `src/gateway/router.ts` 的 `SESSION_LIST` handler 中，返回结果增加 `title` 字段
- [x] 1.4 为 title 自动设置逻辑编写单元测试

## 2. Token Usage 数据管线（服务端）

- [x] 2.1 在 `src/agent/models.ts` 的 `StreamChunk` 类型中新增 `{ type: "usage"; inputTokens: number; outputTokens: number }`
- [x] 2.2 修改 OpenAI adapter：请求 body 加 `stream_options: { include_usage: true }`，解析 usage chunk 并 yield
- [x] 2.3 修改 Anthropic adapter：从 `message_start` 收集 `input_tokens`，从 `message_delta` 收集 `output_tokens`，在流结束时 yield usage chunk
- [x] 2.4 在 `src/agent/runtime.ts` 的 `RuntimeChunk` 类型中新增 `{ type: "usage"; inputTokens: number; outputTokens: number }`
- [x] 2.5 在 `runtime.ts` 的 run 循环中透传 adapter 的 usage chunk
- [x] 2.6 在 `src/gateway/protocol.ts` 新增 `CHAT_USAGE: "chat.usage"` method
- [x] 2.7 在 `src/gateway/router.ts` 的 CHAT_SEND handler 中，遇到 usage chunk 时发送 `chat.usage` WS 事件
- [x] 2.8 在 `src/channels/bridge.ts` 中同步透传 usage chunk（供 Telegram 等非 WebSocket channel 使用）

## 3. 前端 — Stop 按钮

- [x] 3.1 在 `index.html` 中新增 Stop 按钮（与 Send 互斥切换），发送 `chat.abort` 消息
- [x] 3.2 收到 `chat.done` 后恢复 Send 按钮状态

## 4. 前端 — Session 状态管理

- [x] 4.1 新建 JS 层 `sessions` Map（sessionId → { title, createdAt, messagesHTML, tokens, isStreaming, pendingChunks }）
- [x] 4.2 `ws.onmessage` 改为按 `data.params.sessionId` 路由：活跃 session 直接操作 DOM，非活跃写入 pendingChunks buffer
- [x] 4.3 实现 `switchSession(targetId)` 函数：snapshot 当前 DOM → 恢复目标 DOM + replay pendingChunks → 更新 activeSessionId
- [x] 4.4 实现 collapsible block 的事件代理（event delegation），避免 DOM 快照后丢失 click 事件

## 5. 前端 — 侧边栏 UI

- [x] 5.1 修改 body 布局为横向 flex，新增 sidebar 区域（220px 固定宽度）
- [x] 5.2 侧边栏顶部放置 "New Chat" 按钮，从 header 移除原按钮
- [x] 5.3 实现侧边栏 session 列表渲染：title（截断）、相对时间、活跃态高亮、streaming 指示器
- [x] 5.4 侧边栏 session 点击事件绑定 `switchSession()`
- [x] 5.5 `newChat()` 改为：创建新 session → 加入 sessions Map → 切换到新 session → 更新侧边栏

## 6. 前端 — Token 用量显示

- [x] 6.1 在输入区添加 token 计数器 DOM 元素
- [x] 6.2 `ws.onmessage` 处理 `chat.usage` 事件，累加到对应 session 的 tokens 字段
- [x] 6.3 `switchSession()` 时同步更新 token 计数器显示
- [x] 6.4 超过 1000 时格式化为 `x.xk`

## 7. 集成验证

- [x] 7.1 手动验证：启动 gateway → 发送消息 → 点击 New Chat → 侧边栏出现旧会话 → 点击切回 → 消息内容恢复
- [x] 7.2 手动验证：发送消息 → 流式响应中点 Stop → Agent 中断 → 按钮恢复
- [x] 7.3 手动验证：发送消息 → 完成后 token 计数显示 → 切换会话 → token 计数跟随切换
- [x] 7.4 手动验证：会话 A 正在 streaming → 切到会话 B → 切回 A → A 的流式内容完整
