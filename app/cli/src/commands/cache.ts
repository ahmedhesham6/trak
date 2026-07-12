import { loadAuthenticatedPlugin } from "../auth.js";
import { output, outputError, type OutputOpts } from "../output.js";
import { getCacheContext, type CacheContext } from "../cache-store.js";
import { loadConfig } from "../config.js";
import type { TrakBackend, TrakConfig } from "@trak/core";

interface CacheArgs extends OutputOpts {
  action?: string;
  scope?: string;
}

export async function cacheHandler(args: CacheArgs): Promise<void> {
  const action = args.action || "status";

  switch (action) {
    case "status":
      return cacheStatus(args);
    case "clear":
      return cacheClear(args);
    case "refresh":
      return cacheRefresh(args);
    default:
      outputError(`Unknown cache action: ${action}. Use status, clear, or refresh.`);
  }
}

function loadConfigOrFail(): TrakConfig | null {
  const config = loadConfig();
  if (!config.backend) {
    outputError("No backend configured. Run `trak init` first.");
    return null;
  }
  return config;
}

async function cacheStatus(args: CacheArgs): Promise<void> {
  try {
    const config = loadConfigOrFail();
    if (!config) return;
    output(getCacheContext(config).store.status(), args);
  } catch (err) {
    outputError((err as Error).message);
  }
}

async function cacheClear(args: CacheArgs): Promise<void> {
  try {
    const config = loadConfigOrFail();
    if (!config) return;
    getCacheContext(config).store.invalidate(args.scope);
    if (args.scope) {
      console.log(`Cleared cache entries overlapping: ${args.scope}`);
    } else {
      console.log(`Cleared all cache entries for ${config.backend}`);
    }
  } catch (err) {
    outputError((err as Error).message);
  }
}

async function cacheRefresh(args: CacheArgs): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const cache = getCacheContext(config);
    const scope = args.scope ?? "";
    const result = await refreshCache(plugin, cache, scope);
    if (result.refreshed) {
      console.log(`Refreshed cache for "${scope || "/"}": ${result.recordCount} records`);
    } else {
      outputError(result.error ?? "Refresh failed");
    }
  } catch (err) {
    outputError((err as Error).message);
  }
}

/** Pure helper: refresh cache for `scope`, returning a structured result. */
export async function refreshCache(
  plugin: TrakBackend,
  cache: CacheContext,
  scope: string,
): Promise<{ refreshed: true; recordCount: number } | { refreshed: false; error: string }> {
  if (!plugin.snapshot) {
    return { refreshed: false, error: "Active backend does not implement snapshot(); cannot refresh cache." };
  }
  const records = await plugin.snapshot(scope || undefined);
  cache.store.invalidate(scope);
  cache.store.put(scope, records, cache.config.ttlSeconds);
  return { refreshed: true, recordCount: records.length };
}
