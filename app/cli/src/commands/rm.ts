import { resolveType } from "../resolver.js";
import { loadAuthenticatedPlugin } from "../auth.js";
import { outputError } from "../output.js";
import { getCacheContext, withCacheInvalidation } from "../cache-store.js";

export async function rmHandler(args: { path: string }): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const type = resolveType(args.path, config.mappings);
    await withCacheInvalidation(getCacheContext(config), [args.path], () => plugin.delete(args.path, type));
    console.log(`Removed: ${args.path}`);
  } catch (err) {
    outputError((err as Error).message);
  }
}
