import { loadAuthenticatedPlugin } from "../auth.js";
import { output, outputError, useJson, type OutputOpts } from "../output.js";
import { getCacheContext, warmCache, type CacheContext } from "../cache-store.js";
import { matchRecords } from "../cache-search.js";
import type { SearchResult, TrakBackend } from "@trak/core";

let warnedNoSnapshot = false;
function warnNoSnapshotOnce(backend: string): void {
  if (warnedNoSnapshot) return;
  warnedNoSnapshot = true;
  console.error(`Warning: ${backend} backend does not implement snapshot(); grep will use live search.`);
}

/** Reset the once-per-process warn flag (test hook). */
export function __resetGrepWarnings(): void {
  warnedNoSnapshot = false;
}

export interface GrepResult {
  results: SearchResult[];
  stale: boolean;
}

export type GrepOutcome = GrepResult | { strictStale: true; scope: string };

export async function runGrep(
  plugin: TrakBackend,
  cache: CacheContext,
  pattern: string,
  scope: string,
  opts: { refresh?: boolean; strict?: boolean; backendName: string },
): Promise<GrepOutcome> {
  if (!cache.config.enabled) {
    return { results: await plugin.search(pattern, scope), stale: false };
  }

  if (opts.refresh) {
    const results = await plugin.search(pattern, scope);
    await warmCache(plugin, cache, scope);
    return { results, stale: false };
  }

  if (!plugin.snapshot) {
    warnNoSnapshotOnce(opts.backendName);
    return { results: await plugin.search(pattern, scope), stale: false };
  }

  const hit = cache.store.get(scope);
  if (hit.hit) {
    if (hit.stale && opts.strict) return { strictStale: true, scope };
    return { results: matchRecords(hit.records, pattern, scope), stale: hit.stale };
  }

  const results = await plugin.search(pattern, scope);
  await warmCache(plugin, cache, scope);
  return { results, stale: false };
}

export async function grepHandler(
  args: { pattern: string; path?: string; refresh?: boolean; strict?: boolean } & OutputOpts,
): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const scope = args.path || "";
    const cache = getCacheContext(config);

    const outcome = await runGrep(plugin, cache, args.pattern, scope, {
      refresh: args.refresh,
      strict: args.strict,
      backendName: config.backend,
    });

    if ("strictStale" in outcome) {
      outputError(`Cache entry for "${outcome.scope || "/"}" is stale. Run with --refresh.`);
      return;
    }

    if (useJson(args)) {
      output({ results: outcome.results, stale: outcome.stale }, args);
    } else {
      output(outcome.results, args);
      if (outcome.stale) {
        console.log("(stale, run with --refresh)");
      }
    }
  } catch (err) {
    outputError((err as Error).message);
  }
}
