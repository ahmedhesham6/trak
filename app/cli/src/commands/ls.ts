import { resolveType } from "../resolver.js";
import { loadAuthenticatedPlugin } from "../auth.js";
import { output, outputError, useJson, type OutputOpts } from "../output.js";
import { getCacheContext } from "../cache-store.js";
import { findRecordInCache, isBodyType, listChildrenFromCache } from "../cache-search.js";

export async function lsHandler(args: { path?: string } & OutputOpts): Promise<void> {
  try {
    const { plugin, config } = await loadAuthenticatedPlugin();
    const path = args.path || "";
    const segments = path.replace(/\/+$/, "").split("/").filter(Boolean);

    // Try to resolve as a leaf item; absence of a mapping means this is a directory
    let leafType: string | null = null;
    if (path) {
      try {
        leafType = resolveType(path, config.mappings);
      } catch {
        // No mapping → directory path
      }
    }

    // Issue-level (jobs/stage/slug) and docs folder (jobs/stage/slug/docs) are
    // directory-shaped even when they resolve to a leaf type.
    const isIssueDirectory =
      segments[0] === "jobs" &&
      (segments.length === 3 || (segments.length === 4 && segments[3] === "docs"));
    const treatAsDirectory = !leafType || isIssueDirectory;

    const cache = getCacheContext(config);

    if (treatAsDirectory) {
      const cached = listChildrenFromCache(cache, path);
      if (cached) {
        output(cached.items, args);
        if (cached.stale && !useJson(args)) console.log("(stale, run with --refresh)");
        return;
      }

      // Cache miss or empty — fall back to plugin
      if (isIssueDirectory) {
        const node = await plugin.tree(path);
        output(node.children || [], args);
        return;
      }
      if (!path) {
        const node = await plugin.tree();
        output(node.children || [], args);
        return;
      }
      const data = await plugin.read(path, "");
      output(data, args);
      return;
    }

    // Leaf read — try cache for body-bearing types, fall back to plugin otherwise
    if (isBodyType(leafType!)) {
      const cached = findRecordInCache(cache, path);
      if (cached && cached.record.body !== undefined) {
        output(cached.record.body, args);
        if (cached.stale && !useJson(args)) console.log("(stale, run with --refresh)");
        return;
      }
    }

    const data = await plugin.read(path, leafType!);
    output(data, args);
  } catch (err) {
    outputError((err as Error).message);
  }
}
