import { install, VALID_TOOL_IDS } from "@trak/skills";

export function setupSkillsHandler(args: { agents?: string; global?: boolean }): void {
  if (!args.agents) {
    console.error(
      `Usage: trak setup-skills --agents <agent1,agent2,...>\n\nAvailable agents: ${VALID_TOOL_IDS.join(", ")}\nUse --agents all for all agents.`,
    );
    process.exit(1);
  }

  const toolIds =
    args.agents.toLowerCase() === "all"
      ? VALID_TOOL_IDS
      : args.agents.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);

  const invalid = toolIds.filter((t) => !VALID_TOOL_IDS.includes(t));
  if (invalid.length > 0) {
    console.error(
      `Unknown agent(s): ${invalid.join(", ")}\nAvailable: ${VALID_TOOL_IDS.join(", ")}`,
    );
    process.exit(1);
  }

  const global = args.global !== false; // default true
  const results = install(process.cwd(), toolIds, global);
  const scope = global ? "globally" : "locally";

  const total = results.reduce((n, r) => n + r.skillsWritten, 0);
  console.log(`${total} skills installed ${scope} for ${results.length} agent(s)`);
  for (const r of results) {
    console.log(`  ${r.tool}: ${r.skillsWritten} skills`);
  }
}
