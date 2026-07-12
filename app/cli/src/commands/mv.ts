import { resolveType } from "../resolver.js";
import { loadAuthenticatedPlugin } from "../auth.js";
import { outputError } from "../output.js";
import { getCacheContext, withCacheInvalidation } from "../cache-store.js";

export async function mvHandler(args: { from: string; to: string; reason?: string }): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const type = resolveType(args.from, config.mappings);
    await withCacheInvalidation(getCacheContext(config), [args.from, args.to], () =>
      plugin.move(args.from, args.to, type, { reason: args.reason }),
    );
    console.log(`Moved: ${args.from} → ${args.to}`);
  } catch (err) {
    outputError((err as Error).message);
  }
}
