import { describe, test, expect } from "bun:test";
import { resolveType } from "./resolver.js";

const mappings = {
  "profile/*": "linear:document",
  "jobs/*/*": "linear:issue",
  "jobs/*/*/*": "linear:comment",
  "jobs/found/*": "linear:found-issue",
};

describe("resolveType", () => {
  test("matches profile path", () => {
    expect(resolveType("profile/resume", mappings)).toBe("linear:document");
  });

  test("matches job path", () => {
    expect(resolveType("jobs/found/job-123", mappings)).toBe("linear:found-issue");
  });

  test("matches sub-document path", () => {
    expect(resolveType("jobs/found/job-123/notes", mappings)).toBe("linear:comment");
  });

  test("more specific pattern wins", () => {
    // jobs/found/* (specificity 1) beats jobs/*/* (specificity 0) for jobs/found/job-123
    expect(resolveType("jobs/found/job-123", mappings)).toBe("linear:found-issue");
  });

  test("generic pattern matches other stages", () => {
    expect(resolveType("jobs/reviewing/job-456", mappings)).toBe("linear:issue");
  });

  test("throws on no match", () => {
    expect(() => resolveType("unknown/path", mappings)).toThrow("No type mapping found");
  });

  test("strips trailing slashes", () => {
    expect(resolveType("profile/resume/", mappings)).toBe("linear:document");
  });
});
