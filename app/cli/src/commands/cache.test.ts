import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { CacheStore, type CacheRecord, type CacheSnapshot, type TrakBackend } from "@trak/core";
import { refreshCache } from "./cache.js";
import type { CacheContext } from "../cache-store.js";

let rootDir: string;
let store: CacheStore;
let cache: CacheContext;

const records: CacheRecord[] = [
  { path: "jobs/found/a", type: "row", title: "A" },
  { path: "jobs/found/b", type: "row", title: "B" },
];

beforeEach(() => {
  rootDir = mkdtempSync(join(tmpdir(), "trak-cache-cmd-"));
  store = new CacheStore({ rootDir, backend: "test", workspace: "ws1" });
  cache = { store, config: { enabled: true, ttlSeconds: 60 } };
});

afterEach(() => {
  rmSync(rootDir, { recursive: true, force: true });
});

function fakePlugin(snap?: (path?: string) => Promise<CacheSnapshot>): TrakBackend {
  const base: TrakBackend = {
    authenticate: async () => {},
    write: async () => {},
    read: async () => ({}),
    delete: async () => {},
    search: async () => [],
    move: async () => {},
    stat: async () => ({ path: "", type: "" }),
    mkdir: async () => {},
    tree: async () => ({ name: "/", path: "", type: "root" }),
  };
  if (snap) (base as TrakBackend).snapshot = snap;
  return base;
}

describe("CacheStore.status output shape", () => {
  test("returns array of entry descriptors sorted by scope", () => {
    store.put("profile", records.slice(0, 1));
    store.put("jobs", records);
    const entries = store.status();
    expect(entries.map((e) => e.scope)).toEqual(["jobs", "profile"]);
    for (const e of entries) {
      expect(typeof e.ageSeconds).toBe("number");
      expect(typeof e.stale).toBe("boolean");
      expect(typeof e.recordCount).toBe("number");
      expect(typeof e.sizeBytes).toBe("number");
    }
  });

  test("returns empty array when nothing cached", () => {
    expect(store.status()).toEqual([]);
  });
});

describe("CacheStore.invalidate (cache clear)", () => {
  test("clear all removes every entry under backend+workspace", () => {
    store.put("jobs", records);
    store.put("profile", records.slice(0, 1));
    store.invalidate();
    expect(store.status()).toEqual([]);
  });

  test("clear scope removes only overlapping entries", () => {
    store.put("jobs/found", records);
    store.put("jobs/applied", records);
    store.put("profile", records.slice(0, 1));
    store.invalidate("jobs/found");

    const remaining = store.status().map((e) => e.scope).sort();
    expect(remaining).toEqual(["jobs/applied", "profile"]);
  });
});

describe("refreshCache", () => {
  test("calls plugin.snapshot and overwrites the cache entry", async () => {
    store.put("jobs/found", [{ path: "old", type: "row" }]);
    const plugin = fakePlugin(async () => records);

    const result = await refreshCache(plugin, cache, "jobs/found");
    expect(result.refreshed).toBe(true);
    if (!result.refreshed) return;
    expect(result.recordCount).toBe(2);

    const hit = store.get("jobs/found");
    expect(hit.hit).toBe(true);
    if (!hit.hit) return;
    expect(hit.records).toEqual(records);
  });

  test("errors when plugin lacks snapshot()", async () => {
    const plugin = fakePlugin();
    const result = await refreshCache(plugin, cache, "jobs");
    expect(result.refreshed).toBe(false);
    if (result.refreshed) return;
    expect(result.error).toContain("snapshot");
  });

  test("root scope passes undefined to plugin.snapshot", async () => {
    let received: string | undefined = "untouched";
    const plugin = fakePlugin(async (p) => {
      received = p;
      return [];
    });
    await refreshCache(plugin, cache, "");
    expect(received).toBeUndefined();
  });
});
