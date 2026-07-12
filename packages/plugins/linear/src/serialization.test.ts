import { describe, expect, test } from "bun:test";
import { serializeJobDetails, parseJobDetails } from "./serialization";
import type { JobDetails } from "@trak/core";

describe("serializeJobDetails", () => {
  test("serializes full data", () => {
    const data: JobDetails = {
      title: "Senior Engineer",
      company: "Acme",
      url: "https://acme.com/jobs/123",
      salary: "$180k",
      tags: ["python", "go"],
      description: "A great role with lots of responsibility.",
    };
    const result = serializeJobDetails(data);
    expect(result).toContain("**company**: Acme");
    expect(result).toContain("**url**: https://acme.com/jobs/123");
    expect(result).toContain("**salary**: $180k");
    expect(result).toContain("**tags**: python, go");
    expect(result).toContain("**description**:");
    expect(result).toContain("A great role with lots of responsibility.");
    // Title should NOT be in the body
    expect(result).not.toContain("**title**");
  });

  test("serializes minimal data", () => {
    const data: JobDetails = { title: "Engineer", company: "Acme" };
    const result = serializeJobDetails(data);
    expect(result).toBe("**company**: Acme");
  });

  test("omits undefined/null fields", () => {
    const data: JobDetails = { title: "Engineer", company: "Acme", salary: undefined };
    const result = serializeJobDetails(data);
    expect(result).not.toContain("salary");
  });

  test("serializes empty tags as nothing", () => {
    const data: JobDetails = { title: "Engineer", company: "Acme", tags: [] };
    const result = serializeJobDetails(data);
    expect(result).not.toContain("tags");
  });
});

describe("parseJobDetails", () => {
  test("parses full body", () => {
    const body = `**company**: Acme
**url**: https://acme.com
**salary**: $180k
**tags**: python, go

**description**:
A great role.
Multiple lines here.`;

    const result = parseJobDetails("Senior Engineer", body);
    expect(result.title).toBe("Senior Engineer");
    expect(result.company).toBe("Acme");
    expect(result.url).toBe("https://acme.com");
    expect(result.salary).toBe("$180k");
    expect(result.tags).toEqual(["python", "go"]);
    expect(result.description).toBe("A great role.\nMultiple lines here.");
  });

  test("parses empty body", () => {
    const result = parseJobDetails("Engineer", "");
    expect(result.title).toBe("Engineer");
    expect(result.company).toBeUndefined();
  });

  test("handles whitespace body", () => {
    const result = parseJobDetails("Engineer", "   \n  ");
    expect(result.title).toBe("Engineer");
  });

  test("preserves unknown fields", () => {
    const body = "**company**: Acme\n**customField**: hello";
    const result = parseJobDetails("Engineer", body);
    expect(result.company).toBe("Acme");
    expect((result as Record<string, unknown>).customField).toBe("hello");
  });

  test("round-trip preserves data", () => {
    const original: JobDetails = {
      title: "Senior Backend Engineer",
      company: "Stripe",
      url: "https://stripe.com/jobs/123",
      location: "Remote / SF",
      salary: "$180k-$220k",
      source: "stripe.com/jobs",
      tags: ["python", "distributed-systems", "fintech"],
      added: "2026-04-05",
      description: "Build distributed payment systems.\nWork with a world-class team.",
    };

    const serialized = serializeJobDetails(original);
    const parsed = parseJobDetails(original.title, serialized);

    expect(parsed.title).toBe(original.title);
    expect(parsed.company).toBe(original.company);
    expect(parsed.url).toBe(original.url);
    expect(parsed.location).toBe(original.location);
    expect(parsed.salary).toBe(original.salary);
    expect(parsed.source).toBe(original.source);
    expect(parsed.tags).toEqual(original.tags);
    expect(parsed.added).toBe(original.added);
    expect(parsed.description).toBe(original.description);
  });

  test("handles single-line description", () => {
    const body = "**company**: Acme\n**description**: Short desc";
    const result = parseJobDetails("Engineer", body);
    expect(result.description).toBe("Short desc");
  });
});
