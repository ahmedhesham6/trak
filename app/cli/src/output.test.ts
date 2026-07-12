import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { output } from "./output.js";

describe("output", () => {
  let logSpy: ReturnType<typeof spyOn>;
  let tableSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    logSpy = spyOn(console, "log").mockImplementation(() => {});
    tableSpy = spyOn(console, "table").mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    tableSpy.mockRestore();
  });

  test("--json forces JSON output", () => {
    output({ foo: "bar" }, { json: true });
    expect(logSpy).toHaveBeenCalledWith(JSON.stringify({ foo: "bar" }, null, 2));
  });

  test("--table forces table output for arrays", () => {
    output([{ name: "a" }], { table: true });
    expect(tableSpy).toHaveBeenCalledWith([{ name: "a" }]);
  });

  test("--table forces key-value output for objects", () => {
    output({ foo: "bar" }, { table: true });
    expect(logSpy).toHaveBeenCalledWith("foo: bar");
  });

  test("empty array shows (empty) in table mode", () => {
    output([], { table: true });
    expect(logSpy).toHaveBeenCalledWith("(empty)");
  });

  test("scalar values output directly in table mode", () => {
    output("hello", { table: true });
    expect(logSpy).toHaveBeenCalledWith("hello");
  });
});
