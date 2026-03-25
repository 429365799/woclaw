## 1. 项目初始化

- [x] 1.1 创建 package.json（Bun、TypeScript、commander、zod 等依赖）与 tsconfig.json
- [x] 1.2 创建 src/ 目录结构（cli、gateway、agent、channels、skills、config、workspace）
- [x] 1.3 创建 CLI 入口 src/index.ts，注册 woclaw 根命令与 --version

## 2. 配置系统

- [x] 2.1 实现 config/schema.ts：zod 定义配置 schema（agent.model、gateway.port 等）
- [x] 2.2 实现 config/defaults.ts：默认配置值
- [x] 2.3 实现 config/loader.ts：读取 ~/.woclaw/woclaw.json、合并默认值、校验
- [x] 2.4 实现 config set/get/list 的读写与持久化

## 3. Workspace

- [x] 3.1 实现 workspace/index.ts：解析 workspace 路径（默认 ~/.woclaw/workspace）
- [x] 3.2 实现读取 AGENTS.md、SOUL.md、TOOLS.md（文件不存在时跳过）

## 4. Skills 系统

- [x] 4.1 实现 skills/loader.ts：扫描 workspace/skills/*/SKILL.md
- [x] 4.2 解析 SKILL.md frontmatter 与正文，返回 skill 列表与内容

## 5. Gateway 协议与 Session

- [x] 5.1 实现 gateway/protocol.ts：WsMessage 类型与 method 常量
- [x] 5.2 实现 gateway/session.ts：内存 Session 存储（create、list、reset、get、append history）
- [x] 5.3 实现 gateway/router.ts：根据 method 分发到 chat.send、session.create、session.list、session.reset、chat.abort

## 6. Gateway HTTP + WebSocket 服务

- [x] 6.1 使用 Bun.serve() 启动 HTTP 服务，根路径返回 WebChat 静态 HTML 占位
- [x] 6.2 实现 WebSocket 升级（如 /ws），接受连接并解析 JSON 消息
- [x] 6.3 将路由结果通过 WebSocket 回写（chat.stream、tool.call、error 等）

## 7. Agent 模型适配器

- [x] 7.1 定义 agent/models.ts 中 ModelAdapter 接口（chat 返回 AsyncIterable<StreamChunk>）
- [x] 7.2 实现 OpenAI 适配器（openai/*）
- [x] 7.3 实现 Anthropic 适配器（anthropic/*）

## 8. Agent 工具与运行时

- [x] 8.1 实现 agent/tools/index.ts：工具注册表与 bash 工具（超时 30s）
- [x] 8.2 实现 agent/runtime.ts：构建 prompt（workspace + skills + history）、ReAct 循环、工具调用上限 20
- [x] 8.3 流式 yield text delta，并支持 chat.abort 取消

## 9. CLI 子命令

- [x] 9.1 实现 woclaw gateway（--port、--verbose），启动 Gateway 并输出状态
- [x] 9.2 实现 woclaw agent --message：连接 Gateway WS，发送 chat.send，流式输出到终端
- [x] 9.3 实现 woclaw config set/get/list
- [x] 9.4 实现 woclaw onboard：创建 ~/.woclaw/workspace 及 AGENTS.md 模板（可选）

## 10. WebChat 通道

- [x] 10.1 提供 channels/webchat/index.html：标题栏、消息列表、输入框、发送、新对话
- [x] 10.2 实现 WebSocket 连接与 chat.send / chat.stream / session.create / session.reset 的收发
- [x] 10.3 消息列表与流式追加显示，支持简单 Markdown 渲染

## 11. 联调与收尾

- [x] 11.1 确保 woclaw gateway 启动后，浏览器访问 / 可打开 WebChat 并完成一轮对话
- [x] 11.2 确保 woclaw agent --message "hello" 在 Gateway 运行时可收到流式响应
- [x] 11.3 添加 README：安装、配置、启动 Gateway 与 WebChat、环境变量（API keys）
