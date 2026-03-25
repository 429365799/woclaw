## ADDED Requirements

### Requirement: Workspace 目录结构

系统 SHALL 使用 `~/.woclaw/workspace/` 作为 Agent 的工作空间根目录。

#### Scenario: 默认 workspace 路径

- **WHEN** 未配置自定义 workspace 路径
- **THEN** 系统使用 `~/.woclaw/workspace/` 作为 workspace 根目录

#### Scenario: 自定义 workspace 路径

- **WHEN** 配置了 `agents.defaults.workspace` 为 `/path/to/custom`
- **THEN** 系统使用该自定义路径作为 workspace 根目录

### Requirement: Prompt 文件注入

系统 SHALL 从 workspace 目录读取约定的 prompt 文件，注入到 Agent 的系统提示中。

#### Scenario: 读取 AGENTS.md

- **WHEN** `~/.woclaw/workspace/AGENTS.md` 存在
- **THEN** 其内容被注入到 Agent 的系统提示中，作为行为指令

#### Scenario: 读取 SOUL.md

- **WHEN** `~/.woclaw/workspace/SOUL.md` 存在
- **THEN** 其内容被注入到 Agent 的系统提示中，定义 Agent 的身份和人格

#### Scenario: 读取 TOOLS.md

- **WHEN** `~/.woclaw/workspace/TOOLS.md` 存在
- **THEN** 其内容被注入到 Agent 的系统提示中，作为工具使用指南

#### Scenario: 文件不存在时的行为

- **WHEN** workspace 中的某个 prompt 文件不存在
- **THEN** 系统跳过该文件，不报错，使用其余可用文件

### Requirement: Workspace 初始化

系统 SHALL 在首次使用时能够创建 workspace 目录结构。

#### Scenario: onboard 创建 workspace

- **WHEN** 用户运行 `woclaw onboard` 且 workspace 目录不存在
- **THEN** 系统创建 `~/.woclaw/workspace/` 及 `skills/` 子目录
- **AND** 创建包含基本内容的 `AGENTS.md` 模板文件
