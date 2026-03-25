## ADDED Requirements

### Requirement: Skills 目录扫描

系统 SHALL 从 workspace 的 `skills/` 目录中扫描所有子目录，每个包含 `SKILL.md` 的子目录视为一个 skill。

#### Scenario: 扫描存在的 skills

- **WHEN** `~/.woclaw/workspace/skills/` 下存在 `code-review/SKILL.md` 和 `git-helper/SKILL.md`
- **THEN** 系统加载两个 skill：`code-review` 和 `git-helper`

#### Scenario: skills 目录为空

- **WHEN** `~/.woclaw/workspace/skills/` 目录为空或不存在
- **THEN** 系统正常启动，无 skill 被加载

#### Scenario: 子目录无 SKILL.md

- **WHEN** `skills/` 下存在子目录但不包含 `SKILL.md`
- **THEN** 该子目录被忽略，不作为 skill 加载

### Requirement: SKILL.md 解析

系统 SHALL 解析 SKILL.md 文件的 frontmatter（YAML）和 markdown 正文。

#### Scenario: 解析含 frontmatter 的 SKILL.md

- **WHEN** SKILL.md 包含 `---\nname: code-review\ndescription: ...\n---\n正文内容`
- **THEN** 系统提取 `name`、`description` 和正文内容

#### Scenario: 无 frontmatter 的 SKILL.md

- **WHEN** SKILL.md 没有 frontmatter（直接是 markdown）
- **THEN** 系统使用目录名作为 name，正文作为内容

### Requirement: Skills 注入到 Agent 上下文

系统 SHALL 在 Agent 构建 prompt 时，将已加载的 skills 信息注入到系统提示中。

#### Scenario: 注入 skill 列表

- **WHEN** Agent 构建 prompt 且有 2 个已加载 skill
- **THEN** 系统提示中包含 skill 名称和描述的列表，供 Agent 知道自己有哪些能力

#### Scenario: Agent 使用 skill

- **WHEN** 用户请求与某个 skill 相关的任务
- **THEN** Agent 可读取该 skill 的完整 SKILL.md 内容以获取详细指令
