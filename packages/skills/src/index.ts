import path from "path";
import fs from "fs";
import { AI_TOOLS, VALID_TOOL_IDS } from "./config.js";
import { getTrakSkillTemplate, getSkillTemplates } from "./templates/index.js";
import { generateSkillFile } from "./generator.js";

export { AI_TOOLS, VALID_TOOL_IDS } from "./config.js";
export { generateSkillFile } from "./generator.js";
export type { SkillTemplate, AgentTool } from "./types.js";

const TRAK_VERSION = "0.2.0";

export interface InstallResult {
  tool: string;
  skillsWritten: number;
}

function ensureDir(filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getSkillsRoot(tool: typeof AI_TOOLS[number], projectPath: string, global: boolean): string {
  return global ? tool.globalSkillsDir : path.join(projectPath, tool.skillsDir);
}

export function detectInstalledAgents(projectPath: string, global: boolean = false): string[] {
  const found: string[] = [];
  for (const tool of AI_TOOLS) {
    const skillsRoot = getSkillsRoot(tool, projectPath, global);
    const skillPath = path.join(skillsRoot, "trak", "SKILL.md");
    if (fs.existsSync(skillPath)) {
      found.push(tool.value);
    }
  }
  return found;
}

export function install(
  projectPath: string,
  toolIds: string[],
  global: boolean = false,
): InstallResult[] {
  const skillTemplate = getTrakSkillTemplate();
  const skillContent = generateSkillFile(skillTemplate, TRAK_VERSION);
  const subSkills = getSkillTemplates();
  const results: InstallResult[] = [];

  for (const toolId of toolIds) {
    const tool = AI_TOOLS.find((t) => t.value === toolId);
    if (!tool) {
      throw new Error(
        `Unknown tool '${toolId}'. Valid tools: ${VALID_TOOL_IDS.join(", ")}`,
      );
    }

    const skillsRoot = getSkillsRoot(tool, projectPath, global);
    let written = 0;

    // Write main trak skill
    const skillPath = path.join(skillsRoot, "trak", "SKILL.md");
    ensureDir(skillPath);
    fs.writeFileSync(skillPath, skillContent, "utf-8");
    written++;

    // Write per-command skill files
    for (const { template, dirName } of subSkills) {
      const content = generateSkillFile(
        { ...template, metadata: { author: "trak", version: "1.1" } },
        TRAK_VERSION,
      );
      const subPath = path.join(skillsRoot, dirName, "SKILL.md");
      ensureDir(subPath);
      fs.writeFileSync(subPath, content, "utf-8");
      written++;
    }

    results.push({
      tool: tool.name,
      skillsWritten: written,
    });
  }

  return results;
}
