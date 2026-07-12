import { describe, expect, test, beforeEach, afterEach, spyOn } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { CacheStore, type CacheRecord, type CacheSnapshot, type TrakBackend, type TrakConfig } from "@trak/core";
import { getCacheContext, warmCache, withCacheInvalidation } from "./cache-store.js";

let rootDir: string;

beforeEach(() => {
  rootDir = mkdtempSync(join(tmpdir(), "trak-cache-ctx-"));
});

afterEach(() => {
  rmSync(rootDir, { recursive: true, force: true });
});

const baseConfig: TrakConfig = {
  backend: "test",
  mappings: {},
  test: { databaseId: "abc" },
};

function makeCtx(config: TrakConfig = baseConfig) {
  return getCacheContext(config, rootDir);
}

function makePlugin(snap?: (path?: string) => Promise<CacheSnapshot>): TrakBackend {
  return {
    authenticate: async () => {},
    write: async () => {},
    read: async () => ({}),
    delete: async () => {},
    search: async () => [],
    move: async () => {},
    stat: async () => ({ path: "", type: "" }),
    mkdir: async () => {},
    tree: async () => ({ name: "/", path: "", type: "root" }),
    ...(snap ? { snapshot: snap } : {}),
  };
}

describe("getCacheContext", () => {
  test("uses backend + stable workspace key", () => {
    const a = getCacheContext(baseConfig, rootDir);
    const b = getCacheContext(baseConfig, rootDir);
    a.store.put("jobs", [{ path: "jobs/x", type: "test" }]);
    const r = b.store.get("jobs");
    expect(r.hit).toBe(true);
  });

  test("different backends do not share cache", () => {
    const a = getCacheContext({ ...baseConfig, backend: "linear", linear: { teamId: "t" } }, rootDir);
    const b = getCacheContext({ ...baseConfig, backend: "notion", notion: { dbId: "d" } }, rootDir);
    a.store.put("jobs", [{ path: "x", type: "t" }]);
    expect(b.store.get("jobs").hit).toBe(false);
  });

  test("default cache config is enabled with default TTL", () => {
    const ctx = makeCtx();
    expect(ctx.config.enabled).toBe(true);
    expect(ctx.config.ttlSeconds).toBe(900);
  });

  test("respects cache.enabled = false", () => {
    const ctx = makeCtx({ ...baseConfig, cache: { enabled: false } });
    expect(ctx.config.enabled).toBe(false);
  });
});

describe("warmCache", () => {
  test("writes snapshot records to the cache store", async () => {
    const ctx = makeCtx();
    const plugin = makePlugin(async () => [{ path: "jobs/found/a", type: "row", title: "A" }]);

    const ok = await warmCache(plugin, ctx, "jobs/found");
    expect(ok).toBe(true);

    const result = ctx.store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.records).toHaveLength(1);
    expect(result.records[0].path).toBe("jobs/found/a");
  });

  test("skips when cache.enabled is false", async () => {
    const ctx = makeCtx({ ...baseConfig, cache: { enabled: false } });
    let called = false;
    const plugin = makePlugin(async () => {
      called = true;
      return [];
    });

    const ok = await warmCache(plugin, ctx, "jobs");
    expect(ok).toBe(false);
    expect(called).toBe(false);
    expect(ctx.store.get("jobs").hit).toBe(false);
  });

  test("skips when plugin lacks snapshot()", async () => {
    const ctx = makeCtx();
    const plugin = makePlugin(); // no snapshot
    const ok = await warmCache(plugin, ctx, "jobs");
    expect(ok).toBe(false);
  });

  test("snapshot errors do not throw, log to stderr, return false", async () => {
    const ctx = makeCtx();
    const plugin = makePlugin(async () => {
      throw new Error("snapshot blew up");
    });
    const errSpy = spyOn(console, "error").mockImplementation(() => {});

    const ok = await warmCache(plugin, ctx, "jobs");
    expect(ok).toBe(false);
    expect(errSpy).toHaveBeenCalled();
    const msg = errSpy.mock.calls[0]?.[0] as string;
    expect(msg).toContain("cache warm failed");
    expect(msg).toContain("snapshot blew up");

    errSpy.mockRestore();
  });

  test("--refresh invalidates and overwrites a fresh entry", async () => {
    const ctx = makeCtx();
    ctx.store.put("jobs", [{ path: "jobs/old", type: "row" }]);

    const plugin = makePlugin(async () => [{ path: "jobs/new", type: "row" }]);
    const ok = await warmCache(plugin, ctx, "jobs", { refresh: true });
    expect(ok).toBe(true);

    const result = ctx.store.get("jobs");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.records).toEqual([{ path: "jobs/new", type: "row" }]);
  });

  test("passes scope through to plugin.snapshot (root scope as undefined)", async () => {
    const ctx = makeCtx();
    let receivedScope: string | undefined = "untouched";
    const plugin = makePlugin(async (path) => {
      receivedScope = path;
      return [];
    });

    await warmCache(plugin, ctx, "");
    expect(receivedScope).toBeUndefined();

    receivedScope = "untouched";
    await warmCache(plugin, ctx, "jobs/found");
    expect(receivedScope).toBe("jobs/found");
  });
});

describe("withCacheInvalidation", () => {
  const recordA: CacheRecord = { path: "jobs/found/a", type: "row" };

  test("invalidates the listed paths after a successful mutation", async () => {
    const ctx = makeCtx();
    ctx.store.put("jobs/found", [recordA]);
    expect(ctx.store.get("jobs/found").hit).toBe(true);

    await withCacheInvalidation(ctx, ["jobs/found/a"], async () => {
      // Simulated successful backend write.
    });

    expect(ctx.store.get("jobs/found").hit).toBe(false);
  });

  test("does NOT invalidate when the mutation throws", async () => {
    const ctx = makeCtx();
    ctx.store.put("jobs/found", [recordA]);

    await expect(
      withCacheInvalidation(ctx, ["jobs/found/a"], async () => {
        throw new Error("backend exploded");
      }),
    ).rejects.toThrow("backend exploded");

    // Cache entry survives because mutation failed.
    expect(ctx.store.get("jobs/found").hit).toBe(true);
  });

  test("invalidates multiple paths (e.g. mv source + destination)", async () => {
    const ctx = makeCtx();
    ctx.store.put("jobs/found", [recordA]);
    ctx.store.put("jobs/applied", [{ path: "jobs/applied/x", type: "row" }]);

    await withCacheInvalidation(ctx, ["jobs/found/a", "jobs/applied"], async () => {});

    expect(ctx.store.get("jobs/found").hit).toBe(false);
    expect(ctx.store.get("jobs/applied").hit).toBe(false);
  });

  test("returns the mutation's resolved value", async () => {
    const ctx = makeCtx();
    const result = await withCacheInvalidation(ctx, ["x"], async () => "ok");
    expect(result).toBe("ok");
  });
});
