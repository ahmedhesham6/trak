import { describe, expect, test } from "bun:test";
import { parsePath, makeTag, extractTagName } from "./constants";

describe("parsePath", () => {
  test("parses profile path", () => {
    expect(parsePath("profile/resume")).toEqual({
      root: "profile",
      subDoc: "resume",
    });
  });

  test("parses profile root", () => {
    expect(parsePath("profile")).toEqual({
      root: "profile",
      subDoc: undefined,
    });
  });

  test("parses job path with all segments", () => {
    expect(parsePath("jobs/found/job-123/details")).toEqual({
      root: "jobs",
      stage: "found",
      identifier: "job-123",
      subDoc: "details",
    });
  });

  test("parses job path without sub-doc", () => {
    expect(parsePath("jobs/reviewing/job-456")).toEqual({
      root: "jobs",
      stage: "reviewing",
      identifier: "job-456",
      subDoc: undefined,
    });
  });

  test("parses job stage directory", () => {
    expect(parsePath("jobs/applied")).toEqual({
      root: "jobs",
      stage: "applied",
      identifier: undefined,
      subDoc: undefined,
    });
  });

  test("parses jobs root", () => {
    expect(parsePath("jobs")).toEqual({
      root: "jobs",
      stage: undefined,
      identifier: undefined,
      subDoc: undefined,
    });
  });

  test("strips leading and trailing slashes", () => {
    expect(parsePath("/jobs/found/job-123/")).toEqual({
      root: "jobs",
      stage: "found",
      identifier: "job-123",
      subDoc: undefined,
    });
  });
});

describe("makeTag", () => {
  test("creates tag with name", () => {
    expect(makeTag("notes")).toBe("[trak:notes]");
  });

  test("creates tag with move-reason", () => {
    expect(makeTag("move-reason")).toBe("[trak:move-reason]");
  });
});

describe("extractTagName", () => {
  test("extracts name from valid tag", () => {
    expect(extractTagName("[trak:notes]")).toBe("notes");
  });

  test("extracts name with dashes", () => {
    expect(extractTagName("[trak:move-reason]")).toBe("move-reason");
  });

  test("handles whitespace", () => {
    expect(extractTagName("  [trak:notes]  ")).toBe("notes");
  });

  test("returns null for non-tag lines", () => {
    expect(extractTagName("Some regular text")).toBeNull();
  });

  test("returns null for partial tag", () => {
    expect(extractTagName("[trak:notes")).toBeNull();
  });

  test("returns null for empty string", () => {
    expect(extractTagName("")).toBeNull();
  });
});
