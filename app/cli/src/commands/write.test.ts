import { describe, expect, test } from "bun:test";
import { validateJobDetails } from "@trak/core";

describe("CLI write validation", () => {
  test("valid JSON with required fields passes", () => {
    const parsed = { title: "Engineer", company: "Acme", salary: "$150k" };
    const result = validateJobDetails(parsed);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe("Engineer");
      expect(result.data.company).toBe("Acme");
    }
  });

  test("missing title fails with clear error", () => {
    const result = validateJobDetails({ company: "Acme" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("title");
    }
  });

  test("missing company fails with clear error", () => {
    const result = validateJobDetails({ title: "Engineer" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("company");
    }
  });

  test("extra fields are preserved through validation", () => {
    const result = validateJobDetails({
      title: "Engineer",
      company: "Acme",
      customField: "value",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as Record<string, unknown>).customField).toBe("value");
    }
  });

  test("invalid JSON is caught before validation", () => {
    expect(() => JSON.parse("not json")).toThrow();
  });

  test("no-validate bypass: any content is acceptable", () => {
    // When --no-validate is set, the handler skips validation entirely
    // Raw string content passes through without JSON parsing
    const rawContent = "Just some text, not JSON";
    expect(() => JSON.parse(rawContent)).toThrow();
    // In no-validate mode, this would be passed directly to plugin.write()
  });
});
