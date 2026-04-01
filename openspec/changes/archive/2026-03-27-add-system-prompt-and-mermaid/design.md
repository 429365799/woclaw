## Context

当前 Agent 的 system prompt 在 `buildSystemPrompt()` 中组装，来源包括硬编码前缀、workspace 下的 AGENTS.md / SOUL.md / TOOLS.md 文件、MCP instructions 和 Skills。用户只能通过文件系统手动编辑这些 Markdown 文件来影响 prompt，WebChat UI 无任何入口。

此外，system prompt 对所有渠道完全一致——Agent 不知道用户通过什么客户端访问，无法利用特定渠道的渲染能力（如 WebChat 的 Mermaid 图表），也无法避免在能力受限的渠道（如 Telegram）输出无法渲染的格式。

## Goals / Non-Goals

**Goals:**

- 让用户可以在 WebChat UI 中查看和编辑 SOUL.md（Agent 身份设定）
- 让 Agent 感知当前 session 的来源渠道及渲染能力
- 在 WebChat 中引入 Mermaid 图表渲染
- 在 Telegram 等纯文本渠道中引导 Agent 避免使用 Mermaid

**Non-Goals:**

- 不在 UI 中编辑 AGENTS.md 或 TOOLS.md（保持文件编辑方式）
- 不做 system prompt 的版本管理或历史回溯
- 不引入前端构建工具链（保持单 HTML 文件 + CDN 模式）
- 不做 Mermaid 的实时预览（streaming 阶段仍为纯文本，完成后才渲染）

## Decisions

### D1: SOUL.md HTTP API 模式

**选择**: 新增 `soul-http.ts` 模块，提供 GET/PUT `/api/soul`，模式与现有 `skills-http.ts` 完全一致。

**理由**: skills-http.ts 已建立了 WebChat HTTP API 的模式（路由匹配 → handler → 在 channel.ts 中串联）。复用同一模式降低认知成本。

**替代方案**: 在 `skills-http.ts` 中增加路由 → 但 soul 和 skills 是不同概念，文件会变得臃肿。

### D2: Session channel 字段传递

**选择**: 在 `Session` 接口和 `CreateSessionOptions` 中新增可选 `channel?: string` 字段。由各调用方在创建 session 时传入。

- WebChat router 的 `session.create` handler → `channel: "webchat"`
- ChannelBridge → 从 compositeKey 中提取 channel name 或由 Channel 实现传入
- CLI（默认 session）→ `channel: "cli"`

**理由**: 最小侵入性修改。Session 是 agent.run() 已有的参数，只需要在其中加一个字段，buildSystemPrompt 即可读取。

**替代方案**: 在 history 中注入 system message → 不够干净，会污染对话历史。

### D3: buildSystemPrompt 渠道感知

**选择**: `buildSystemPrompt(mcpInstructions, channel?)` 在末尾追加一个 `## 客户端能力` 段落，根据 channel 值注入不同描述。

- `"webchat"`: 声明支持 Markdown + Mermaid，引导 Agent 优先用 mermaid 绘制图表
- `"telegram"`: 声明仅支持纯文本和基础 Markdown，建议避免 mermaid
- 未知或缺失 channel: 不注入任何内容（保持现有行为）

**理由**: 将渠道能力视为 prompt 的一部分，而非硬编码逻辑。未来新增渠道只需添加对应的能力描述。

### D4: Mermaid 渲染策略

**选择**: CDN 引入 mermaid@11，在 `chat.done` 事件中 `marked.parse()` 之后做后处理 — 遍历 `code.language-mermaid` 元素，调用 `mermaid.render()` 替换为 SVG。

**理由**: 与现有 marked 渲染管线解耦，渲染失败时回退为代码块显示。不影响 streaming 阶段的实时文本展示。

**替代方案**: 自定义 marked renderer 直接输出 mermaid → 在 streaming 阶段会产生问题（部分 mermaid 代码会尝试渲染并报错）。

### D5: 前端 System 编辑 UI

**选择**: 复用现有 Skills Modal 的模式 — sidebar 加入 "System" 入口，点击弹出 Modal 显示 textarea + Save/Close 按钮。

**理由**: 保持 UI 一致性，Skills 的 Modal 模式已经验证可行。

## Risks / Trade-offs

- **[Mermaid CDN 加载] → 缓解**: mermaid.js (~200KB gzip) 会增加首次加载时间。使用 `defer` 加载 + 仅在需要时初始化。如果 CDN 不可达，mermaid 代码块仍以普通代码显示。
- **[Prompt 长度增加] → 可接受**: 每次请求增加约 100-200 token 的渠道能力描述。相对于 AGENTS.md + Skills 的内容来说开销很小。
- **[SOUL.md 并发写入] → 低风险**: 单用户场景，不存在真正的并发问题。文件写入使用 Bun.write() 原子操作。
