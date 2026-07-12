import { join } from "path";
import { homedir } from "os";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import type { TrakConfig } from "@trak/core";

const CONFIG_DIR = join(homedir(), ".trak");
const CONFIG_PATH = join(CONFIG_DIR, "config.json");

const DEFAULT_CONFIG: TrakConfig = {
  backend: "",
  mappings: {},
};

export function getConfigPath(): string {
  return CONFIG_PATH;
}

export function loadConfig(configPath: string = CONFIG_PATH): TrakConfig {
  if (!existsSync(configPath)) {
    return { ...DEFAULT_CONFIG };
  }
  const raw = readFileSync(configPath, "utf-8");
  return JSON.parse(raw) as TrakConfig;
}

export function saveConfig(config: TrakConfig, configPath: string = CONFIG_PATH): void {
  const dir = configPath === CONFIG_PATH ? CONFIG_DIR : join(configPath, "..");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf-8");
}

const ENV_KEY_MAP: Record<string, string[]> = {
  linear: ["TRAK_LINEAR_API_KEY", "LINEAR_API_KEY"],
  notion: ["TRAK_NOTION_API_KEY", "NOTION_API_KEY"],
};

export function resolveApiKey(backend: string, config: TrakConfig): string | undefined {
  const envKeys = ENV_KEY_MAP[backend] ?? [];
  for (const key of envKeys) {
    const val = process.env[key];
    if (val) return val;
  }
  const backendConfig = config[backend] as Record<string, unknown> | undefined;
  return backendConfig?.apiKey as string | undefined;
}
