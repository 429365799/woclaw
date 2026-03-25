import type { Command } from "commander";
import { ensureWorkspace } from "../workspace/index.js";
import { getConfigPath, getWoclawDir } from "../config/index.js";
import { mkdir } from "fs/promises";

export function registerOnboardCommand(program: Command): void {
  program
    .command("onboard")
    .description("Set up Woclaw workspace and configuration")
    .action(async () => {
      console.log("\n  🦞 Woclaw Onboarding\n");

      const woclawDir = getWoclawDir();
      await mkdir(woclawDir, { recursive: true });
      console.log(`  ✓ Config directory: ${woclawDir}`);

      const wsPath = await ensureWorkspace();
      console.log(`  ✓ Workspace: ${wsPath}`);

      console.log(`  ✓ Config file: ${getConfigPath()}`);

      console.log(`\n  Setup complete! Next steps:\n`);
      console.log(`  1. Set your API key:`);
      console.log(`     export OPENAI_API_KEY="sk-..."`);
      console.log(`     # or: export ANTHROPIC_API_KEY="sk-ant-..."`);
      console.log(`  2. Choose a model:`);
      console.log(`     woclaw config set agent.model "openai/gpt-4o"`);
      console.log(`  3. Start the gateway:`);
      console.log(`     woclaw gateway`);
      console.log(`  4. Open http://localhost:10045 in your browser\n`);
    });
}
