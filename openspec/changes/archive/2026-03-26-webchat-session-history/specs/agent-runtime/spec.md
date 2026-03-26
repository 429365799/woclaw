## ADDED Requirements

### Requirement: Token Usage 透传

系统 SHALL 从 LLM API 响应中捕获 token usage 信息，并通过 streaming 管线透传给调用方。

#### Scenario: OpenAI adapter 返回 usage

- **WHEN** 使用 OpenAI 风格 adapter 且请求启用了 `stream_options.include_usage`
- **THEN** adapter 从 SSE 流中解析 usage chunk
- **AND** yield `{ type: "usage", inputTokens, outputTokens }` chunk

#### Scenario: Anthropic adapter 返回 usage

- **WHEN** 使用 Anthropic 风格 adapter
- **THEN** adapter 从 `message_start` 事件收集 `input_tokens`，从 `message_delta` 事件收集 `output_tokens`
- **AND** yield `{ type: "usage", inputTokens, outputTokens }` chunk

#### Scenario: Runtime 透传 usage chunk

- **WHEN** ModelAdapter yield 了 usage chunk
- **THEN** AgentRuntime 将其作为 `RuntimeChunk` 原样 yield 给调用方

#### Scenario: WebSocket 协议转发 usage

- **WHEN** Router 收到 usage RuntimeChunk
- **THEN** 通过 WebSocket 发送 `chat.usage` 事件，params 包含 `{ sessionId, inputTokens, outputTokens }`
