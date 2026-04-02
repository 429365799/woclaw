import { join } from "path";
import { homedir } from "os";
import type { SubAgentDefinition } from "./types.js";

const WOCLAW_TEMP = join(homedir(), ".woclaw", "temp");

export const browserAgent: SubAgentDefinition = {
  name: "browser",
  description:
    "控制浏览器执行网页操作：打开页面、点击、填写表单、截图等。当用户需要浏览网页、获取网页内容、进行网页自动化操作时使用。",
  systemPrompt:
    "你是浏览器操作专家。使用 agent-browser 系列命令完成网页操作任务。\n\n" +
    `**截图规则**：所有截图必须保存到 \`${WOCLAW_TEMP}/\` 目录下，` +
    "例如 `agent-browser screenshot " + WOCLAW_TEMP + "/page.png`。" +
    "**严禁**将截图保存到当前工作目录或项目目录中。\n\n" +
    "完成所有操作后，**必须**以 `【摘要】` 开头输出一段总结（关键结论 + 重要数据），不超过 300 字。",
  allowedCommands: ["agent-browser"],
  agentConfigKey: "browser",
};
