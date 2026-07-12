import { join } from "path";
import { homedir } from "os";
import type { AgentTool } from "./types.js";

const home = homedir();

export const AI_TOOLS: AgentTool[] = [
  { name: "Claude Code", value: "claude", skillsDir: ".claude/skills", globalSkillsDir: join(home, ".claude/skills") },
  { name: "Codex", value: "codex", skillsDir: ".agents/skills", globalSkillsDir: join(home, ".codex/skills") },
  { name: "Cursor", value: "cursor", skillsDir: ".agents/skills", globalSkillsDir: join(home, ".cursor/skills") },
  { name: "Windsurf", value: "windsurf", skillsDir: ".windsurf/skills", globalSkillsDir: join(home, ".codeium/windsurf/skills") },
  { name: "GitHub Copilot", value: "github-copilot", skillsDir: ".agents/skills", globalSkillsDir: join(home, ".copilot/skills") },
  { name: "Gemini CLI", value: "gemini", skillsDir: ".agents/skills", globalSkillsDir: join(home, ".gemini/skills") },
  { name: "Pi", value: "pi", skillsDir: ".pi/skills", globalSkillsDir: join(home, ".pi/agent/skills") },
  { name: "Cline", value: "cline", skillsDir: ".agents/skills", globalSkillsDir: join(home, ".agents/skills") },
  { name: "RooCode", value: "roocode", skillsDir: ".roo/skills", globalSkillsDir: join(home, ".roo/skills") },
  { name: "Auggie (Augment CLI)", value: "auggie", skillsDir: ".augment/skills", globalSkillsDir: join(home, ".augment/skills") },
  { name: "Continue", value: "continue", skillsDir: ".continue/skills", globalSkillsDir: join(home, ".continue/skills") },
  { name: "Trae", value: "trae", skillsDir: ".trae/skills", globalSkillsDir: join(home, ".trae/skills") },
  { name: "Kiro", value: "kiro", skillsDir: ".kiro/skills", globalSkillsDir: join(home, ".kiro/skills") },
  { name: "OpenCode", value: "opencode", skillsDir: ".agents/skills", globalSkillsDir: join(home, ".config/opencode/skills") },
  { name: "Qoder", value: "qoder", skillsDir: ".qoder/skills", globalSkillsDir: join(home, ".qoder/skills") },
  { name: "Kilo Code", value: "kilocode", skillsDir: ".kilocode/skills", globalSkillsDir: join(home, ".kilocode/skills") },
  { name: "OpenClaw", value: "openclaw", skillsDir: "skills", globalSkillsDir: join(home, ".openclaw/skills") },
];

export const VALID_TOOL_IDS = AI_TOOLS.map((t) => t.value);
