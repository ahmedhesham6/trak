import { loadAuthenticatedPlugin } from "../auth.js";
import { outputError } from "../output.js";
import { getCacheContext, withCacheInvalidation } from "../cache-store.js";

export async function mkdirHandler(args: { path: string }): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    await withCacheInvalidation(getCacheContext(config), [args.path], () => plugin.mkdir(args.path));
    console.log(`Created: ${args.path}`);
  } catch (err) {
    outputError((err as Error).message);
  }
}
