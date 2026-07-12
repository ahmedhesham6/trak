import { loadConfig, saveConfig, getConfigPath } from "../config.js";
import { output, outputError, type OutputOpts } from "../output.js";
import { defaultMappings } from "@trak/linear";

const PLUGIN_DEFAULT_MAPPINGS: Record<string, Record<string, string>> = {
  linear: defaultMappings,
};

export async function configHandler(args: { action?: string; key?: string } & OutputOpts): Promise<void> {
  try {
    const config = loadConfig();

    if (!args.action) {
      output(config, args);
      return;
    }

    switch (args.action) {
      case "backend": {
        if (!args.key) {
          if (config.backend) {
            console.log(config.backend);
          } else {
            console.log("No backend configured.");
          }
          return;
        }
        config.backend = args.key;
        const defaults = PLUGIN_DEFAULT_MAPPINGS[args.key];
        if (defaults) {
          config.mappings = { ...defaults };
        }
        saveConfig(config);
        console.log(`Backend set to: ${args.key}`);
        break;
      }
      case "set": {
        if (!args.key) {
          outputError("Usage: trak config set <key-name>");
          return;
        }
        const value = await promptForValue(args.key);
        const backendSection = (config[config.backend] as Record<string, unknown>) ?? {};
        backendSection[args.key] = value;
        config[config.backend] = backendSection;
        saveConfig(config);
        console.log(`Set ${args.key}`);
        break;
      }
      case "get": {
        if (!args.key) {
          outputError("Usage: trak config get <key-name>");
          return;
        }
        const backendSection = config[config.backend] as Record<string, unknown> | undefined;
        const val = backendSection?.[args.key];
        if (val !== undefined) {
          console.log(val);
        } else {
          console.log(`Key not found: ${args.key}`);
        }
        break;
      }
      default:
        outputError(`Unknown config action: ${args.action}. Use: backend, set, get`);
    }
  } catch (err) {
    outputError((err as Error).message);
  }
}

async function promptForValue(keyName: string): Promise<string> {
  process.stdout.write(`Enter value for ${keyName}: `);
  const reader = Bun.stdin.stream().getReader();
  const { value } = await reader.read();
  reader.releaseLock();
  return Buffer.from(value!).toString("utf-8").trim();
}
