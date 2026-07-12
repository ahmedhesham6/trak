import { describe, it, expect, afterEach } from "bun:test";
import fs from "fs";
import path from "path";
import os from "os";
import { install } from "./index.js";

describe("install", () => {
  const tmpDir = path.join(os.tmpdir(), `trak-skills-test-${Date.now()}`);

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true });
    }
  });

  it("writes command files and skill for claude", () => {
    fs.mkdirSync(tmpDir, { recursive: true });
    const results = install(tmpDir, ["claude"]);

    expect(results).toHaveLength(1);
    expect(results[0].tool).toBe("Claude Code");
    expect(results[0].commandsWritten).toBe(3);
    expect(results[0].skillWritten).toBe(true);

    // Check command files exist
    expect(
      fs.existsSync(path.join(tmpDir, ".claude/commands/trak/search.md")),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(tmpDir, ".claude/commands/trak/answer.md")),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(tmpDir, ".claude/commands/trak/update-profile.md"),
      ),
    ).toBe(true);

    // Check skill file exists
    expect(
      fs.existsSync(path.join(tmpDir, ".claude/skills/trak/SKILL.md")),
    ).toBe(true);
  });

  it("writes for multiple tools", () => {
    fs.mkdirSync(tmpDir, { recursive: true });
    const results = install(tmpDir, ["claude", "cursor"]);

    expect(results).toHaveLength(2);
    expect(
      fs.existsSync(path.join(tmpDir, ".claude/commands/trak/search.md")),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(tmpDir, ".cursor/commands/trak-search.md")),
    ).toBe(true);
  });

  it("throws for unknown tool", () => {
    fs.mkdirSync(tmpDir, { recursive: true });
    expect(() => install(tmpDir, ["nonexistent"])).toThrow("Unknown tool");
  });
});
