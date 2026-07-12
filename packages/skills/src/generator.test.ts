import { describe, it, expect } from "bun:test";
import { generateCommand, generateCommands, generateSkillFile } from "./generator.js";
import { claudeAdapter } from "./adapters/claude.js";
import type { CommandContent, SkillTemplate } from "./types.js";

const sampleContent: CommandContent = {
  id: "search",
  name: "Trak: Search",
  description: "Search for jobs",
  category: "Workflow",
  tags: ["jobs"],
  body: "Search instructions here",
};

describe("generateCommand", () => {
  it("combines content and adapter", () => {
    const result = generateCommand(sampleContent, claudeAdapter);
    expect(result.path).toBe(".claude/commands/trak/search.md");
    expect(result.fileContent).toContain("Search instructions here");
    expect(result.fileContent).toContain('name: "Trak: Search"');
  });
});

describe("generateCommands", () => {
  it("generates one entry per content", () => {
    const contents: CommandContent[] = [
      sampleContent,
      { ...sampleContent, id: "answer", name: "Trak: Answer" },
    ];
    const results = generateCommands(contents, claudeAdapter);
    expect(results).toHaveLength(2);
    expect(results[0].path).toBe(".claude/commands/trak/search.md");
    expect(results[1].path).toBe(".claude/commands/trak/answer.md");
  });
});

describe("generateSkillFile", () => {
  it("generates SKILL.md content with frontmatter", () => {
    const template: SkillTemplate = {
      name: "trak",
      description: "Job hunting CLI",
      instructions: "You have access to trak...",
      metadata: { author: "trak", version: "1.0" },
    };
    const result = generateSkillFile(template, "0.1.0");
    expect(result).toContain("name: trak");
    expect(result).toContain("description: Job hunting CLI");
    expect(result).toContain('generatedBy: "0.1.0"');
    expect(result).toContain("You have access to trak...");
  });
});
