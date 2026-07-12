import { install, detectInstalledAgents, VALID_TOOL_IDS } from "@trak/skills";
import { defaultMappings as linearMappings } from "@trak/linear";
import { defaultMappings as notionMappings } from "@trak/notion";
import { outputError } from "../output.js";
import { loadConfig, saveConfig } from "../config.js";

const DEFAULT_MAPPINGS: Record<string, Record<string, string>> = {
  linear: linearMappings,
  notion: notionMappings,
};

function updateMappings(): number {
  const config = loadConfig();
  if (!config.backend) return 0;

  const defaults = DEFAULT_MAPPINGS[config.backend];
  if (!defaults) return 0;

  let added = 0;
  for (const [pattern, type] of Object.entries(defaults)) {
    if (!(pattern in config.mappings)) {
      config.mappings[pattern] = type;
      added++;
    }
  }

  if (added > 0) {
    saveConfig(config);
  }
  return added;
}

export function updateHandler(args: { agents?: string; global?: boolean }): void {
  try {
    // Update config mappings with any new defaults from the plugin
    const newMappings = updateMappings();
    if (newMappings > 0) {
      console.log(`Added ${newMappings} new path mapping(s) to config`);
    }

    const global = args.global !== false; // default true
    const projectPath = process.cwd();
    let toolIds: string[];

    if (args.agents) {
      if (args.agents.toLowerCase() === "all") {
        toolIds = VALID_TOOL_IDS;
      } else {
        toolIds = args.agents.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
        const invalid = toolIds.filter((t) => !VALID_TOOL_IDS.includes(t));
        if (invalid.length > 0) {
          outputError(`Unknown agent(s): ${invalid.join(", ")}\nAvailable: ${VALID_TOOL_IDS.join(", ")}`);
          return;
        }
      }
    } else {
      // Try global first, then local
      toolIds = detectInstalledAgents(projectPath, true);
      if (toolIds.length === 0) {
        toolIds = detectInstalledAgents(projectPath, false);
      }
      if (toolIds.length === 0) {
        outputError("No agents found. Run `trak init` first.");
        return;
      }
    }

    const results = install(projectPath, toolIds, global);
    const scope = global ? "globally" : "locally";

    const total = results.reduce((n, r) => n + r.skillsWritten, 0);
    console.log(`Updated ${results.length} agent(s) ${scope}: ${total} skills`);
    for (const r of results) {
      console.log(`  ${r.tool}: ${r.skillsWritten} skills`);
    }
  } catch (err) {
    outputError((err as Error).message);
  }
}
