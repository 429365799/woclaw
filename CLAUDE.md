# Critical Rules
- Zero Placeholder Policy: 严禁交付 // TODO 或空函数。若因上下文不足无法实现，必须停止并询问，禁止猜测逻辑。
- Type Safety: 严禁使用 any。所有从内核返回的数据必须经过 Zod 或类型断言校验。