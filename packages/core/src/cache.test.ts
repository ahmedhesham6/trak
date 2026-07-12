import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  CacheStore,
  scopeContains,
  workspaceKeyFromConfig,
  resolveCacheConfig,
  DEFAULT_TTL_SECONDS,
} from "./cache.js";
import type { CacheRecord } from "./index.js";

let rootDir: string;

beforeEach(() => {
  rootDir = mkdtempSync(join(tmpdir(), "trak-cache-test-"));
});

afterEach(() => {
  rmSync(rootDir, { recursive: true, force: true });
});

function makeStore(opts: { now?: () => number; maxBytes?: number } = {}): CacheStore {
  return new CacheStore({
    rootDir,
    backend: "test",
    workspace: "ws1",
    now: opts.now,
    maxBytes: opts.maxBytes,
  });
}

const recordA: CacheRecord = { path: "jobs/found/a", type: "test:row", title: "Alpha", body: "python rocks" };
const recordB: CacheRecord = { path: "jobs/found/b", type: "test:row", title: "Beta", body: "rust is nice" };
const recordC: CacheRecord = { path: "profile/resume", type: "test:doc", body: "Senior engineer" };

describe("scopeContains", () => {
  test("root contains everything", () => {
    expect(scopeContains("", "")).toBe(true);
    expect(scopeContains("", "jobs")).toBe(true);
    expect(scopeContains("", "jobs/found/a")).toBe(true);
  });

  test("equal scopes contain each other", () => {
    expect(scopeContains("jobs/found", "jobs/found")).toBe(true);
  });

  test("parent contains child", () => {
    expect(scopeContains("jobs", "jobs/found")).toBe(true);
    expect(scopeContains("jobs/found", "jobs/found/a")).toBe(true);
  });

  test("disjoint scopes do not contain each other", () => {
    expect(scopeContains("jobs", "profile")).toBe(false);
    expect(scopeContains("jobs/found", "jobs/applied")).toBe(false);
  });

  test("prefix without slash boundary does not match", () => {
    expect(scopeContains("jobs/found", "jobs/foundling")).toBe(false);
  });

  test("trailing slashes are ignored (jobs/ ~ jobs)", () => {
    expect(scopeContains("jobs/", "jobs/found")).toBe(true);
    expect(scopeContains("jobs/", "jobs/")).toBe(true);
    expect(scopeContains("jobs", "jobs/found/")).toBe(true);
    expect(scopeContains("/jobs/", "jobs/found")).toBe(true);
  });
});

describe("CacheStore scope normalization", () => {
  test("put('jobs/') and get('jobs') hit the same entry", () => {
    const store = new CacheStore({ rootDir, backend: "test", workspace: "ws1" });
    store.put("jobs/", [{ path: "jobs/found/x", type: "row" }]);

    const r = store.get("jobs");
    expect(r.hit).toBe(true);
    if (!r.hit) return;
    expect(r.scope).toBe("jobs");
  });

  test("invalidate('jobs/') removes entries put under 'jobs'", () => {
    const store = new CacheStore({ rootDir, backend: "test", workspace: "ws1" });
    store.put("jobs", [{ path: "jobs/x", type: "row" }]);
    store.invalidate("jobs/");
    expect(store.get("jobs").hit).toBe(false);
  });
});

describe("CacheStore put/get round-trip", () => {
  test("put then get returns the same records", () => {
    const store = makeStore();
    store.put("jobs/found", [recordA, recordB]);

    const result = store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.records).toEqual([recordA, recordB]);
    expect(result.stale).toBe(false);
    expect(result.scope).toBe("jobs/found");
  });

  test("get on empty cache returns miss", () => {
    const store = makeStore();
    expect(store.get("anything")).toEqual({ hit: false });
  });

  test("put creates cache directory with restrictive perms", () => {
    const store = makeStore();
    store.put("jobs", [recordA]);

    const dir = join(rootDir, "test", "ws1");
    expect(existsSync(dir)).toBe(true);
    const mode = statSync(dir).mode & 0o777;
    expect(mode).toBe(0o700);
  });

  test("put overwrites existing scope", () => {
    const store = makeStore();
    store.put("jobs/found", [recordA]);
    store.put("jobs/found", [recordB]);

    const result = store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.records).toEqual([recordB]);
  });

  test("put with empty records writes a valid empty entry", () => {
    const store = makeStore();
    store.put("profile", []);

    const result = store.get("profile");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.records).toEqual([]);
  });
});

describe("CacheStore scope containment lookup", () => {
  test("returns smallest covering scope", () => {
    const store = makeStore();
    store.put("", [recordA, recordB, recordC]);
    store.put("jobs", [recordA, recordB]);
    store.put("jobs/found", [recordA]);

    const result = store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.scope).toBe("jobs/found");
    expect(result.records).toEqual([recordA]);
  });

  test("falls back to broader scope when no exact match", () => {
    const store = makeStore();
    store.put("", [recordA, recordB, recordC]);

    const result = store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.scope).toBe("");
  });

  test("returns miss when no scope covers the request", () => {
    const store = makeStore();
    store.put("profile", [recordC]);

    const result = store.get("jobs/found");
    expect(result.hit).toBe(false);
  });
});

describe("CacheStore TTL freshness", () => {
  test("fresh entry is not stale", () => {
    let now = 1_000_000;
    const store = makeStore({ now: () => now });
    store.put("jobs/found", [recordA], 60);
    now += 30 * 1000; // 30s

    const result = store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.stale).toBe(false);
  });

  test("entry past TTL is stale", () => {
    let now = 1_000_000;
    const store = makeStore({ now: () => now });
    store.put("jobs/found", [recordA], 60);
    now += 61 * 1000;

    const result = store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.stale).toBe(true);
  });

  test("default TTL is applied when not provided", () => {
    let now = 1_000_000;
    const store = makeStore({ now: () => now });
    store.put("jobs/found", [recordA]);

    const result = store.get("jobs/found");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.ttlSeconds).toBe(DEFAULT_TTL_SECONDS);
  });
});

describe("CacheStore invalidate", () => {
  test("invalidate removes matching scope", () => {
    const store = makeStore();
    store.put("jobs/found", [recordA]);
    store.put("profile", [recordC]);

    store.invalidate("jobs/found");
    expect(store.get("jobs/found").hit).toBe(false);
    expect(store.get("profile").hit).toBe(true);
  });

  test("invalidate removes ancestor and descendant scopes", () => {
    const store = makeStore();
    store.put("", [recordA]);
    store.put("jobs", [recordA]);
    store.put("jobs/found", [recordA]);
    store.put("profile", [recordC]);

    store.invalidate("jobs/found");
    // Both broader scopes (which would include jobs/found) and exact get cleared
    expect(store.get("jobs/found").hit).toBe(false);
    expect(store.get("profile").hit).toBe(true);
  });

  test("invalidate without scope clears everything", () => {
    const store = makeStore();
    store.put("jobs", [recordA]);
    store.put("profile", [recordC]);

    store.invalidate();
    expect(store.get("jobs").hit).toBe(false);
    expect(store.get("profile").hit).toBe(false);
  });

  test("invalidate is a no-op on empty cache", () => {
    const store = makeStore();
    expect(() => store.invalidate("jobs")).not.toThrow();
    expect(() => store.invalidate()).not.toThrow();
  });
});

describe("CacheStore status", () => {
  test("status reports each entry sorted by scope", () => {
    let now = 1_000_000;
    const store = makeStore({ now: () => now });
    store.put("profile", [recordC]);
    now += 5_000;
    store.put("jobs", [recordA, recordB], 60);

    const entries = store.status();
    expect(entries.map((e) => e.scope)).toEqual(["jobs", "profile"]);

    const jobs = entries.find((e) => e.scope === "jobs")!;
    expect(jobs.recordCount).toBe(2);
    expect(jobs.stale).toBe(false);
    expect(jobs.sizeBytes).toBeGreaterThan(0);

    const profile = entries.find((e) => e.scope === "profile")!;
    expect(profile.recordCount).toBe(1);
    expect(profile.ageSeconds).toBeGreaterThanOrEqual(5);
  });

  test("status returns empty array when no cache exists", () => {
    const store = makeStore();
    expect(store.status()).toEqual([]);
  });
});

describe("CacheStore eviction", () => {
  test("evicts oldest entries when cap exceeded", () => {
    let now = 1_000_000;
    // Tiny cap so two ~200-byte entries would overflow
    const store = makeStore({ now: () => now, maxBytes: 250 });

    const big = (suffix: string): CacheRecord => ({
      path: `jobs/found/${suffix}`,
      type: "test",
      body: "x".repeat(150),
    });

    store.put("scope-a", [big("a")]);
    now += 1000;
    store.put("scope-b", [big("b")]);

    // scope-a should have been evicted to make room for scope-b.
    expect(store.get("scope-a").hit).toBe(false);
    expect(store.get("scope-b").hit).toBe(true);
  });

  test("does not evict when under cap", () => {
    const store = makeStore({ maxBytes: 10 * 1024 });
    store.put("scope-a", [recordA]);
    store.put("scope-b", [recordB]);

    expect(store.get("scope-a").hit).toBe(true);
    expect(store.get("scope-b").hit).toBe(true);
  });

  test("replacing an existing scope reclaims its size first", () => {
    let now = 1_000_000;
    const store = makeStore({ now: () => now, maxBytes: 250 });

    const big = (suffix: string): CacheRecord => ({
      path: `p/${suffix}`,
      type: "t",
      body: "x".repeat(150),
    });

    store.put("scope-a", [big("a1")]);
    now += 1000;
    // Replacing scope-a with same-size payload should not evict anything
    store.put("scope-a", [big("a2")]);

    expect(store.get("scope-a").hit).toBe(true);
  });
});

describe("CacheStore atomic writes", () => {
  test("leftover .tmp files do not corrupt reads", () => {
    const store = makeStore();
    store.put("jobs", [recordA]);

    // Simulate a crashed prior write leaving a .tmp file behind
    const dir = join(rootDir, "test", "ws1");
    writeFileSync(join(dir, "abandoned.jsonl.tmp-1234-abcdef"), "garbage", "utf-8");
    writeFileSync(join(dir, "abandoned.meta.json.tmp-1234-abcdef"), "garbage", "utf-8");

    const result = store.get("jobs");
    expect(result.hit).toBe(true);
    if (!result.hit) return;
    expect(result.records).toEqual([recordA]);

    // Status should ignore garbage tmp files (they don't end in .meta.json or .jsonl)
    const entries = store.status();
    expect(entries.length).toBe(1);
  });

  test("data and meta files are renamed into place atomically", () => {
    const store = makeStore();
    store.put("jobs", [recordA]);

    const dir = join(rootDir, "test", "ws1");
    const files = readdirSync(dir);
    expect(files.some((f) => f.endsWith(".jsonl"))).toBe(true);
    expect(files.some((f) => f.endsWith(".meta.json"))).toBe(true);
    expect(files.some((f) => f.includes(".tmp-"))).toBe(false);
  });

  test("meta file is valid JSON pointing at the right scope", () => {
    const store = makeStore();
    store.put("jobs/found", [recordA, recordB]);

    const dir = join(rootDir, "test", "ws1");
    const metaFile = readdirSync(dir).find((f) => f.endsWith(".meta.json"))!;
    const meta = JSON.parse(readFileSync(join(dir, metaFile), "utf-8"));
    expect(meta.scope).toBe("jobs/found");
    expect(meta.recordCount).toBe(2);
    expect(typeof meta.fetchedAt).toBe("number");
  });
});

describe("workspaceKeyFromConfig", () => {
  test("same config yields same key", () => {
    const a = workspaceKeyFromConfig({ databaseId: "abc", profilePageId: "xyz" });
    const b = workspaceKeyFromConfig({ databaseId: "abc", profilePageId: "xyz" });
    expect(a).toBe(b);
  });

  test("key is order-independent", () => {
    const a = workspaceKeyFromConfig({ databaseId: "abc", profilePageId: "xyz" });
    const b = workspaceKeyFromConfig({ profilePageId: "xyz", databaseId: "abc" });
    expect(a).toBe(b);
  });

  test("different configs yield different keys", () => {
    const a = workspaceKeyFromConfig({ databaseId: "abc" });
    const b = workspaceKeyFromConfig({ databaseId: "different" });
    expect(a).not.toBe(b);
  });

  test("undefined config still produces a stable key", () => {
    const a = workspaceKeyFromConfig(undefined);
    const b = workspaceKeyFromConfig(undefined);
    expect(a).toBe(b);
    expect(typeof a).toBe("string");
    expect(a.length).toBeGreaterThan(0);
  });
});

describe("resolveCacheConfig", () => {
  test("defaults when config is missing", () => {
    expect(resolveCacheConfig(undefined)).toEqual({
      enabled: true,
      ttlSeconds: DEFAULT_TTL_SECONDS,
    });
  });

  test("respects explicit values", () => {
    expect(resolveCacheConfig({ enabled: false, ttlSeconds: 60 })).toEqual({
      enabled: false,
      ttlSeconds: 60,
    });
  });

  test("partial override keeps other defaults", () => {
    expect(resolveCacheConfig({ ttlSeconds: 30 })).toEqual({
      enabled: true,
      ttlSeconds: 30,
    });
  });
});
