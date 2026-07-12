import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { join } from "path";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { loadConfig, saveConfig, resolveApiKey } from "./config.js";
import type { TrakConfig } from "@trak/core";

describe("config", () => {
  let tempDir: string;
  let configPath: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "trak-test-"));
    configPath = join(tempDir, "config.json");
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true });
  });

  test("loadConfig returns default when file missing", () => {
    const config = loadConfig(configPath);
    expect(config.backend).toBe("");
    expect(config.mappings).toEqual({});
  });

  test("saveConfig and loadConfig round-trip", () => {
    const config: TrakConfig = {
      backend: "linear",
      mappings: { "profile/*": "linear:document" },
    };
    saveConfig(config, configPath);
    const loaded = loadConfig(configPath);
    expect(loaded.backend).toBe("linear");
    expect(loaded.mappings["profile/*"]).toBe("linear:document");
  });

  test("saveConfig creates directory if missing", () => {
    const nestedPath = join(tempDir, "nested", "config.json");
    const config: TrakConfig = { backend: "linear", mappings: {} };
    saveConfig(config, nestedPath);
    const loaded = loadConfig(nestedPath);
    expect(loaded.backend).toBe("linear");
  });
});

describe("resolveApiKey", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  test("env var takes precedence", () => {
    process.env = { ...originalEnv, TRAK_LINEAR_API_KEY: "env-key" };
    const config: TrakConfig = {
      backend: "linear",
      mappings: {},
      linear: { apiKey: "config-key" },
    };
    expect(resolveApiKey("linear", config)).toBe("env-key");
  });

  test("falls back to config", () => {
    process.env = { ...originalEnv };
    delete process.env.TRAK_LINEAR_API_KEY;
    delete process.env.LINEAR_API_KEY;
    const config: TrakConfig = {
      backend: "linear",
      mappings: {},
      linear: { apiKey: "config-key" },
    };
    expect(resolveApiKey("linear", config)).toBe("config-key");
  });

  test("returns undefined when nothing set", () => {
    process.env = { ...originalEnv };
    delete process.env.TRAK_LINEAR_API_KEY;
    delete process.env.LINEAR_API_KEY;
    const config: TrakConfig = { backend: "linear", mappings: {} };
    expect(resolveApiKey("linear", config)).toBeUndefined();
  });
});
