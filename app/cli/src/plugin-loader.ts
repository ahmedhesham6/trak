import type { TrakBackend, TrakConfig, PluginRegistry } from "@trak/core";
import { LinearBackend } from "@trak/linear";
import { NotionBackend } from "@trak/notion";

const registry: PluginRegistry = {
  linear: () => new LinearBackend(),
  notion: () => new NotionBackend(),
};

export function loadPlugin(config: TrakConfig): TrakBackend {
  if (!config.backend) {
    throw new Error("No backend configured. Run: trak config backend <name>");
  }

  const factory = registry[config.backend];
  if (!factory) {
    throw new Error(
      `Unknown backend: ${config.backend}. Available: ${Object.keys(registry).join(", ")}`
    );
  }

  return factory();
}
