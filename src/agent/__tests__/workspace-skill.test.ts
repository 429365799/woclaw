import { describe, test, expect } from "bun:test";
import { executeSaveWorkspaceSkill } from "../tools/workspace-skill.js";

describe("save_workspace_skill", () => {
  test("拒绝非法 slug", async () => {
    const r = await executeSaveWorkspaceSkill({
      slug: "../evil",
      name: "x",
      description: "d",
      body: "b",
    });
    expect(r).toContain("invalid slug");
  });

  test("缺少必填字段时返回错误", async () => {
    const r = await executeSaveWorkspaceSkill({
      slug: "ok-slug",
      name: "",
      description: "d",
      body: "b",
    });
    expect(r).toContain("name is required");
  });
});
