import { resolveType } from "../resolver.js";
import { loadAuthenticatedPlugin } from "../auth.js";
import { output, outputError, useJson, type OutputOpts } from "../output.js";
import { getCacheContext } from "../cache-store.js";
import { findRecordInCache, isBodyType } from "../cache-search.js";

export async function readHandler(args: { path: string } & OutputOpts): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const type = resolveType(args.path, config.mappings);

    // Body-bearing types (profile pages, child pages, linear docs/comments) can be
    // served from the cache when present — read() returns the same markdown string
    // that snapshot stores in record.body
    if (isBodyType(type)) {
      const cache = getCacheContext(config);
      const cached = findRecordInCache(cache, args.path);
      if (cached && cached.record.body !== undefined) {
        console.log(cached.record.body);
        if (cached.stale && !useJson(args)) console.log("(stale, run with --refresh)");
        return;
      }
    }

    const data = await plugin.read(args.path, type);
    if (typeof data === "string") {
      console.log(data);
    } else {
      output(data, args);
    }
  } catch (err) {
    outputError((err as Error).message);
  }
}
