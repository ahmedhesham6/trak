import { join } from "node:path";
import { homedir } from "node:os";
import {
  CacheStore,
  resolveCacheConfig,
  workspaceKeyFromConfig,
  type ResolvedCacheConfig,
  type TrakBackend,
  type TrakConfig,
} from "@trak/core";

const CACHE_ROOT = join(homedir(), ".trak", "cache");

export interface CacheContext {
  store: CacheStore;
  config: ResolvedCacheConfig;
}

export function getCacheContext(config: TrakConfig, rootDir: string = CACHE_ROOT): CacheContext {
  const backend = config.backend || "unknown";
  const workspace = workspaceKeyFromConfig(config[backend]);
  const resolved = resolveCacheConfig(config.cache);
  const store = new CacheStore({ rootDir, backend, workspace });
  return { store, config: resolved };
}

export function getCacheRoot(): string {
  return CACHE_ROOT;
}

/**
 * Warm the cache for a given scope by calling plugin.snapshot.
 * Returns true if the cache was written, false otherwise (snapshot missing or failed).
 * Errors are reported to stderr but never thrown.
 */
export async function warmCache(
  plugin: TrakBackend,
  cache: CacheContext,
  scope: string,
  opts: { refresh?: boolean } = {},
): Promise<boolean> {
  if (!cache.config.enabled || !plugin.snapshot) return false;
  if (opts.refresh) cache.store.invalidate(scope);
  try {
    const records = await plugin.snapshot(scope || undefined);
    cache.store.put(scope, records, cache.config.ttlSeconds);
    return true;
  } catch (err) {
    console.error(`Warning: cache warm failed: ${(err as Error).message}`);
    return false;
  }
}

/**
 * Run a mutation against the backend and invalidate cache scopes on success.
 * Failures from `mutation` are re-thrown without touching the cache.
 */
export async function withCacheInvalidation<T>(
  cache: CacheContext,
  paths: string[],
  mutation: () => Promise<T>,
): Promise<T> {
  const result = await mutation();
  for (const path of paths) cache.store.invalidate(path);
  return result;
}
