import type { Command } from "commander";
import {
  getConfigValue,
  setConfigValue,
  listConfig,
  getConfigPath,
} from "../config/index.js";

export function registerConfigCommand(program: Command): void {
  const configCmd = program
    .command("config")
    .description("View and modify Woclaw configuration");

  configCmd
    .command("get <key>")
    .description("Get a configuration value")
    .action(async (key: string) => {
      const value = await getConfigValue(key);
      if (value === undefined) {
        console.log(`(not set)`);
      } else {
        console.log(value);
      }
    });

  configCmd
    .command("set <key> <value>")
    .description("Set a configuration value")
    .action(async (key: string, value: string) => {
      await setConfigValue(key, value);
      console.log(`Set ${key} = ${value}`);
    });

  configCmd
    .command("list")
    .description("List all configuration values")
    .action(async () => {
      const config = await listConfig();
      console.log(`Config file: ${getConfigPath()}\n`);
      for (const [key, value] of Object.entries(config)) {
        console.log(`  ${key} = ${JSON.stringify(value)}`);
      }
    });
}
