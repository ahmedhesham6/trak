import { resolveType } from "../resolver.js";
import { loadAuthenticatedPlugin } from "../auth.js";
import { output, outputError, type OutputOpts } from "../output.js";

export async function statHandler(args: { path: string } & OutputOpts): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const type = resolveType(args.path, config.mappings);
    const data = await plugin.stat(args.path, type);
    output(data, args);
  } catch (err) {
    outputError((err as Error).message);
  }
}
