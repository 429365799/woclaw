#!/usr/bin/env bun
import { createCli } from "./cli/index.js";

const program = createCli();
program.parse(process.argv);
