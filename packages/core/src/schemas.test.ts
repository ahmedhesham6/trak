import { describe, expect, test } from "bun:test";
import { JobDetailsSchema, PipelineStageSchema } from "./schemas";

describe("JobDetailsSchema", () => {
  test("accepts valid full data", () => {
    const data = {
      title: "Senior Engineer",
      company: "Acme",
      url: "https://acme.com/jobs/123",
      location: "Remote",
      salary: "$180k-$220k",
      description: "A great role...",
      source: "acme.com",
      tags: ["python", "go"],
      added: "2026-04-05",
      reason: "",
    };
    const result = JobDetailsSchema.parse(data);
    expect(result.title).toBe("Senior Engineer");
    expect(result.tags).toEqual(["python", "go"]);
  });

  test("accepts minimal data (title + company only)", () => {
    const result = JobDetailsSchema.parse({ title: "Engineer", company: "Acme" });
    expect(result.title).toBe("Engineer");
    expect(result.company).toBe("Acme");
    expect(result.url).toBeUndefined();
  });

  test("rejects missing title", () => {
    expect(() => JobDetailsSchema.parse({ company: "Acme" })).toThrow();
  });

  test("rejects missing company", () => {
    expect(() => JobDetailsSchema.parse({ title: "Engineer" })).toThrow();
  });

  test("rejects empty title", () => {
    expect(() => JobDetailsSchema.parse({ title: "", company: "Acme" })).toThrow();
  });

  test("preserves extra fields via passthrough", () => {
    const data = { title: "Engineer", company: "Acme", customField: "hello", priority: 5 };
    const result = JobDetailsSchema.parse(data);
    expect((result as Record<string, unknown>).customField).toBe("hello");
    expect((result as Record<string, unknown>).priority).toBe(5);
  });
});

describe("PipelineStageSchema", () => {
  test("accepts valid stages", () => {
    expect(PipelineStageSchema.parse("found")).toBe("found");
    expect(PipelineStageSchema.parse("did-not-fit")).toBe("did-not-fit");
    expect(PipelineStageSchema.parse("rejected")).toBe("rejected");
  });

  test("rejects invalid stage", () => {
    expect(() => PipelineStageSchema.parse("unknown-stage")).toThrow();
  });
});
