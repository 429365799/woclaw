---
name: Woclaw WebChat 与技能沉淀
description: 在对话中把可复用的排障步骤与经验写入 workspace 技能库
---

# Woclaw WebChat 技能沉淀

当用户希望**避免下次重复踩坑**、或明确要求「总结成 skill / 经验」时：

1. 与用户确认简短的 **skill 名称**（展示名）和 **URL 友好 slug**（小写字母、数字、连字符，例如 `fix-gateway-proxy`）。
2. 将本次对话中的**问题现象、根因、解决步骤、注意事项**整理为 Markdown 正文（条理清晰，可执行）。
3. 调用工具 **`save_workspace_skill`** 写入 `~/.woclaw/workspace/skills/<slug>/SKILL.md`；写入后用户可在 WebChat 侧边栏「技能」中查看或删除。

不要为琐碎、一次性的对话创建 skill；仅当经验**可泛化**到同类问题时再沉淀。
