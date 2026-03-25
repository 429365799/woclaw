import { Command } from "commander";
import { version } from "../../package.json";
import { registerGatewayCommand } from "./gateway.js";
import { registerAgentCommand } from "./agent.js";
import { registerConfigCommand } from "./config.js";
import { registerOnboardCommand } from "./onboard.js";
import { registerChannelCommand } from "./channel.js";

export function createCli(): Command {
  const program = new Command();

  program
    .name("woclaw")
    .description("Personal AI Agent OS — Gateway + Agent Runtime + Skills")
    .version(version);

  registerGatewayCommand(program);
  registerAgentCommand(program);
  registerConfigCommand(program);
  registerOnboardCommand(program);
  registerChannelCommand(program);

  return program;
}
