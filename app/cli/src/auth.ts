import type { TrakBackend, TrakConfig } from "@trak/core";
import { loadConfig, resolveApiKey } from "./config.js";
import { loadPlugin } from "./plugin-loader.js";

export interface AuthenticatedPlugin {
  plugin: TrakBackend;
  config: TrakConfig;
}

export async function loadAuthenticatedPlugin(): Promise<AuthenticatedPlugin> {
  const config = loadConfig();
  const plugin = loadPlugin(config);

  const apiKey = resolveApiKey(config.backend, config);
  const backendConfig = config[config.backend] as Record<string, unknown> | undefined;

  const credentials: Record<string, string> = {};
  if (apiKey) credentials.apiKey = apiKey;

  // Pass all string values from backend config as credentials
  if (backendConfig) {
    for (const [key, value] of Object.entries(backendConfig)) {
      if (typeof value === "string" && key !== "apiKey") {
        credentials[key] = value;
      }
    }
  }

  await plugin.authenticate(credentials);

  return { plugin, config };
}
