import type { TrakBackend, TreeNode, TrakConfig } from "@trak/core";
import { loadConfig, saveConfig, resolveApiKey } from "../config.js";
import { loadPlugin } from "../plugin-loader.js";
import { resolveType } from "../resolver.js";
import { defaultMappings as linearMappings } from "@trak/linear";
import { defaultMappings as notionMappings } from "@trak/notion";

const PLUGIN_DEFAULT_MAPPINGS: Record<string, Record<string, string>> = {
  linear: linearMappings,
  notion: notionMappings,
};

interface MigrateArgs {
  target: string;
  dryRun?: boolean;
  switch?: boolean;
  targetConfig?: string;
}

interface MigrationItem {
  path: string;
  sourceType: string;
  targetType: string;
  kind: "profile" | "job" | "sub-doc" | "doc";
}

interface MigrationResult {
  migrated: number;
  errors: { path: string; error: string }[];
}

export async function migrateHandler(args: MigrateArgs): Promise<void> {
  const config = loadConfig();

  // Same-backend guard
  if (args.target === config.backend) {
    console.error(`Error: Source and target backends are the same: ${args.target}`);
    process.exit(1);
  }

  if (!config.backend) {
    console.error("Error: No backend configured. Run `trak init` first.");
    process.exit(1);
  }

  // --- Authenticate source backend ---
  console.log(`Source backend: ${config.backend}`);
  const sourcePlugin = loadPlugin(config);
  const sourceApiKey = resolveApiKey(config.backend, config);
  const sourceBackendConfig = config[config.backend] as Record<string, unknown> | undefined;
  const sourceCredentials: Record<string, string> = {};
  if (sourceApiKey) sourceCredentials.apiKey = sourceApiKey;
  if (sourceBackendConfig) {
    for (const [key, value] of Object.entries(sourceBackendConfig)) {
      if (typeof value === "string" && key !== "apiKey") {
        sourceCredentials[key] = value;
      }
    }
  }

  try {
    await sourcePlugin.authenticate(sourceCredentials);
  } catch (err) {
    console.error(`Error authenticating source backend: ${(err as Error).message}`);
    process.exit(1);
  }

  // --- Authenticate target backend ---
  console.log(`Target backend: ${args.target}`);
  const targetMappings = PLUGIN_DEFAULT_MAPPINGS[args.target];
  if (!targetMappings) {
    console.error(`Error: Unknown target backend: ${args.target}`);
    process.exit(1);
  }

  const targetConfig: TrakConfig = {
    backend: args.target,
    mappings: targetMappings,
  };

  // Resolve target credentials from --target-config or env vars / existing config
  const targetCredentials: Record<string, string> = {};

  if (args.targetConfig) {
    try {
      const parsed = JSON.parse(args.targetConfig) as Record<string, string>;
      Object.assign(targetCredentials, parsed);
    } catch {
      console.error("Error: --target-config must be valid JSON");
      process.exit(1);
    }
  } else {
    // Try env vars
    const targetApiKey = resolveApiKey(args.target, targetConfig);
    if (targetApiKey) targetCredentials.apiKey = targetApiKey;

    // Try existing config section for target backend
    const existingTargetConfig = config[args.target] as Record<string, unknown> | undefined;
    if (existingTargetConfig) {
      for (const [key, value] of Object.entries(existingTargetConfig)) {
        if (typeof value === "string" && !(key in targetCredentials)) {
          targetCredentials[key] = value;
        }
      }
    }
  }

  if (!targetCredentials.apiKey) {
    console.error(`Error: No credentials found for target backend: ${args.target}`);
    console.error(`Set TRAK_${args.target.toUpperCase()}_API_KEY or use --target-config`);
    process.exit(1);
  }

  const targetPlugin = loadPlugin(targetConfig);
  try {
    await targetPlugin.authenticate(targetCredentials);
  } catch (err) {
    console.error(`Error authenticating target backend: ${(err as Error).message}`);
    process.exit(1);
  }

  // --- Scaffold target ---
  if (targetPlugin.scaffold) {
    console.log("Scaffolding target backend...");
    try {
      await targetPlugin.scaffold();
    } catch (err) {
      console.error(`Warning: Target scaffolding failed: ${(err as Error).message}`);
      console.error("Continuing — target may already be scaffolded.");
    }
  }

  // --- Build migration list ---
  console.log("Discovering items to migrate...");
  const sourceTree = await sourcePlugin.tree();
  const sourceMappings = config.mappings;
  const items = buildMigrationList(sourceTree, sourceMappings, targetMappings);

  if (items.length === 0) {
    console.log("Nothing to migrate.");
    return;
  }

  // --- Dry run ---
  if (args.dryRun) {
    printDryRun(items);
    return;
  }

  // --- Execute migration ---
  const result = await executeMigration(sourcePlugin, targetPlugin, items);

  // --- Summary ---
  printSummary(result, items.length);

  // --- Switch backend ---
  if (args.switch && result.errors.length === 0) {
    const updatedConfig: TrakConfig = {
      ...config,
      backend: args.target,
      mappings: targetMappings,
    };
    // Preserve target backend credentials in config
    if (args.targetConfig) {
      try {
        (updatedConfig as Record<string, unknown>)[args.target] = JSON.parse(args.targetConfig);
      } catch { /* already validated above */ }
    }
    saveConfig(updatedConfig);
    console.log(`\nBackend switched to ${args.target} in ~/.trak/config.json`);
  } else if (args.switch && result.errors.length > 0) {
    console.log("\nSkipping backend switch due to migration errors.");
  }
}

// --- Tree walk and item discovery ---

function buildMigrationList(
  tree: TreeNode,
  sourceMappings: Record<string, string>,
  targetMappings: Record<string, string>,
): MigrationItem[] {
  const items: MigrationItem[] = [];
  const profileItems: MigrationItem[] = [];
  const jobItems: MigrationItem[] = [];

  collectItems(tree, sourceMappings, targetMappings, profileItems, jobItems);

  // Profile first, then jobs (with sub-docs/docs after each job)
  items.push(...profileItems);
  items.push(...jobItems);

  return items;
}

function collectItems(
  node: TreeNode,
  sourceMappings: Record<string, string>,
  targetMappings: Record<string, string>,
  profileItems: MigrationItem[],
  jobItems: MigrationItem[],
): void {
  // Skip root and directory nodes — only collect leaf items
  if (node.path && !isDirectoryNode(node)) {
    try {
      const sourceType = resolveType(node.path, sourceMappings);
      const targetType = resolveType(node.path, targetMappings);
      const kind = classifyItem(node.path);

      const item: MigrationItem = { path: node.path, sourceType, targetType, kind };

      if (kind === "profile") {
        profileItems.push(item);
      } else {
        jobItems.push(item);
      }
    } catch {
      // Skip items that don't have a type mapping (e.g., directory nodes)
    }
  }

  if (node.children) {
    for (const child of node.children) {
      collectItems(child, sourceMappings, targetMappings, profileItems, jobItems);
    }
  }
}

function isDirectoryNode(node: TreeNode): boolean {
  return node.type === "root" || node.type === "directory" ||
    node.type === "linear:status" || node.type === "notion:stage" ||
    node.type === "linear:issue-doc-list" || node.type === "notion:doc-list";
}

function classifyItem(path: string): MigrationItem["kind"] {
  if (path.startsWith("profile/")) return "profile";
  const segments = path.split("/");
  if (segments.length === 3) return "job"; // jobs/<stage>/<slug>
  if (segments[3] === "docs") return "doc"; // jobs/<stage>/<slug>/docs/<name>
  return "sub-doc"; // jobs/<stage>/<slug>/<name>
}

// --- Migration execution ---

async function executeMigration(
  source: TrakBackend,
  target: TrakBackend,
  items: MigrationItem[],
): Promise<MigrationResult> {
  const errors: { path: string; error: string }[] = [];
  let migrated = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const progress = `(${i + 1}/${items.length})`;

    try {
      const data = await source.read(item.path, item.sourceType);
      await target.write(item.path, item.targetType, data, {});
      migrated++;
      console.log(`  ${progress} ${item.path}`);
    } catch (err) {
      const message = (err as Error).message;
      errors.push({ path: item.path, error: message });
      console.error(`  ${progress} FAILED ${item.path}: ${message}`);
    }
  }

  return { migrated, errors };
}

// --- Output ---

function printDryRun(items: MigrationItem[]): void {
  const counts = { profile: 0, job: 0, "sub-doc": 0, doc: 0 };

  console.log("\nDry run — items that would be migrated:\n");
  for (const item of items) {
    console.log(`  ${item.path}  (${item.sourceType} → ${item.targetType})`);
    counts[item.kind]++;
  }

  console.log(`\nSummary: ${items.length} items total`);
  console.log(`  Profile pages: ${counts.profile}`);
  console.log(`  Jobs:          ${counts.job}`);
  console.log(`  Sub-documents: ${counts["sub-doc"]}`);
  console.log(`  Docs:          ${counts.doc}`);
}

function printSummary(result: MigrationResult, total: number): void {
  console.log(`\nMigration complete: ${result.migrated}/${total} items migrated, ${result.errors.length} errors`);

  if (result.errors.length > 0) {
    console.log("\nFailed items:");
    for (const { path, error } of result.errors) {
      console.log(`  ${path}: ${error}`);
    }
  }
}
