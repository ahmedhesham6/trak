import { describe, expect, test } from "bun:test";
import type { CacheRecord } from "@trak/core";

import { matchRecords } from "./cache-search.js";

const job: CacheRecord = {
  path: "jobs/found/stripe-sbe",
  type: "notion:database-row",
  title: "Senior Backend Engineer",
  fields: { company: "Stripe", location: "Remote", tags: ["python", "remote"] },
};

const childPage: CacheRecord = {
  path: "jobs/found/stripe-sbe/notes",
  type: "notion:child-page",
  title: "notes",
  body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. We use python heavily for backend work. Sed do eiusmod tempor incididunt ut labore.",
};

const profile: CacheRecord = {
  path: "profile/resume",
  type: "notion:page",
  title: "resume",
  body: "Senior engineer specializing in distributed python systems.",
};

describe("matchRecords", () => {
  test("matches title on row records", () => {
    const r = matchRecords([job], "engineer", "");
    expect(r).toHaveLength(1);
    expect(r[0].path).toBe("jobs/found/stripe-sbe");
    expect(r[0].matches).toContain("Senior Backend Engineer");
  });

  test("matches string field on row records", () => {
    const r = matchRecords([job], "stripe", "");
    expect(r).toHaveLength(1);
    expect(r[0].matches).toContain("Stripe");
  });

  test("matches array field values on row records", () => {
    const r = matchRecords([job], "python", "");
    expect(r[0].matches).toContain("python");
  });

  test("body match returns 60-char snippet around first hit", () => {
    const r = matchRecords([childPage], "python", "");
    expect(r).toHaveLength(1);
    expect(r[0].matches[0]).toContain("python");
    expect(r[0].matches[0].length).toBeLessThanOrEqual(60 + "python".length + 60);
  });

  test("profile body match returns snippet", () => {
    const r = matchRecords([profile], "python", "");
    expect(r).toHaveLength(1);
    expect(r[0].matches[0]).toContain("python");
  });

  test("returns no match when query is absent", () => {
    expect(matchRecords([job, profile], "rust", "")).toEqual([]);
  });

  test("filters by scope", () => {
    const r = matchRecords([job, profile], "python", "profile");
    expect(r.map((x) => x.path)).toEqual(["profile/resume"]);
  });

  test("scope jobs/found includes only matching paths", () => {
    const other: CacheRecord = {
      path: "jobs/applied/google",
      type: "notion:database-row",
      title: "Python Engineer",
      fields: { company: "Google" },
    };
    const r = matchRecords([job, other], "python", "jobs/found");
    expect(r.map((x) => x.path)).toEqual(["jobs/found/stripe-sbe"]);
  });

  test("case-insensitive match", () => {
    const r = matchRecords([job], "STRIPE", "");
    expect(r[0].matches).toContain("Stripe");
  });
});
