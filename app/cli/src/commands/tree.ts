import { loadAuthenticatedPlugin } from "../auth.js";
import { outputTree, outputError, type OutputOpts } from "../output.js";
import { getCacheContext, warmCache } from "../cache-store.js";

export async function treeHandler(args: { path?: string; refresh?: boolean } & OutputOpts): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const scope = args.path || "";
    const node = await plugin.tree(scope || undefined);
    outputTree(node, args);

    const cache = getCacheContext(config);
    await warmCache(plugin, cache, scope, { refresh: args.refresh });
  } catch (err) {
    outputError((err as Error).message);
  }
}
