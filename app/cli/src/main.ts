#!/usr/bin/env bun
import yargs, { type Argv } from "yargs";
import { hideBin } from "yargs/helpers";
import { lsHandler } from "./commands/ls.js";
import { treeHandler } from "./commands/tree.js";
import { readHandler } from "./commands/read.js";
import { writeHandler } from "./commands/write.js";
import { mkdirHandler } from "./commands/mkdir.js";
import { mvHandler } from "./commands/mv.js";
import { rmHandler } from "./commands/rm.js";
import { grepHandler } from "./commands/grep.js";
import { statHandler } from "./commands/stat.js";
import { configHandler } from "./commands/config.js";
import { cacheHandler } from "./commands/cache.js";
import { initHandler } from "./commands/init.js";
import { updateHandler } from "./commands/update.js";
import { migrateHandler } from "./commands/migrate.js";

yargs(hideBin(process.argv))
  .scriptName("trak")
  .usage("$0 <command> [args]")
  .command("init", "Set up trak (backend, API key, team)", (y: Argv) => {
    return y.option("agents", { type: "string", describe: "AI agents to set up (comma-separated, or 'all')" });
  }, initHandler)
  .command("ls [path]", "List directory contents", (y: Argv) => {
    return y.positional("path", { type: "string", default: "" });
  }, lsHandler)
  .command("tree [path]", "Display full directory tree", (y: Argv) => {
    return y
      .positional("path", { type: "string", default: "" })
      .option("refresh", { type: "boolean", default: false, describe: "Bypass cache and re-fetch" });
  }, treeHandler)
  .command("read <path>", "Read item content", (y: Argv) => {
    return y.positional("path", { type: "string", demandOption: true });
  }, readHandler)
  .command("write <path>", "Create or update item", (y: Argv) => {
    return y
      .positional("path", { type: "string", demandOption: true })
      .option("data", { type: "string", describe: "Inline data" })
      .option("file", { type: "string", describe: "Read data from file" })
      .option("append", { type: "boolean", default: false, describe: "Append instead of overwrite" })
      .option("no-validate", { type: "boolean", default: false, describe: "Skip schema validation" });
  }, writeHandler)
  .command("mkdir <path>", "Create directory", (y: Argv) => {
    return y.positional("path", { type: "string", demandOption: true });
  }, mkdirHandler)
  .command("mv <from> <to>", "Move item", (y: Argv) => {
    return y
      .positional("from", { type: "string", demandOption: true })
      .positional("to", { type: "string", demandOption: true })
      .option("reason", { type: "string", describe: "Reason for move" });
  }, mvHandler)
  .command("rm <path>", "Remove item", (y: Argv) => {
    return y.positional("path", { type: "string", demandOption: true });
  }, rmHandler)
  .command("grep <pattern> [path]", "Search items", (y: Argv) => {
    return y
      .positional("pattern", { type: "string", demandOption: true })
      .positional("path", { type: "string", default: "" })
      .option("refresh", { type: "boolean", default: false, describe: "Bypass cache and force live search" })
      .option("strict", { type: "boolean", default: false, describe: "Fail when only a stale cache entry would be used" });
  }, grepHandler)
  .command("stat <path>", "Show item metadata", (y: Argv) => {
    return y.positional("path", { type: "string", demandOption: true });
  }, statHandler)
  .command("update", "Update skill files to latest templates", (y: Argv) => {
    return y
      .option("agents", { type: "string", describe: "AI agents to update (comma-separated, or 'all')" })
      .option("global", { type: "boolean", default: true, describe: "Install globally (default)" })
      .option("local", { type: "boolean", describe: "Install to project directory" });
  }, (args) => updateHandler({ ...args, global: !args.local }))

  .command("migrate", "Migrate data to a different backend", (y: Argv) => {
    return y
      .option("target", { type: "string", demandOption: true, describe: "Target backend (e.g. notion, linear)" })
      .option("dry-run", { type: "boolean", default: false, describe: "Preview migration without writing" })
      .option("switch", { type: "boolean", default: false, describe: "Switch active backend after migration" })
      .option("target-config", { type: "string", describe: "Target backend credentials as JSON" });
  }, (args) => migrateHandler({ target: args.target as string, dryRun: args.dryRun as boolean, switch: args.switch as boolean, targetConfig: args.targetConfig as string | undefined }))
  .command("config [action] [key]", "Manage configuration", (y: Argv) => {
    return y
      .positional("action", { type: "string", choices: ["backend", "set", "get"] as const })
      .positional("key", { type: "string" });
  }, configHandler)
  .command("cache [action] [scope]", "Inspect or invalidate the local cache", (y: Argv) => {
    return y
      .positional("action", { type: "string", choices: ["status", "clear", "refresh"] as const, default: "status" })
      .positional("scope", { type: "string" });
  }, cacheHandler)
  .option("json", { type: "boolean", describe: "Force JSON output" })
  .option("table", { type: "boolean", describe: "Force table output" })
  .demandCommand(1, "You need to specify a command")
  .strict()
  .version(process.env.TRAK_VERSION ?? "dev")
  .help()
  .parse();
