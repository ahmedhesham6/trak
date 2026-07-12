import { describe, expect, test, beforeEach, afterEach, spyOn } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { CacheStore, type CacheRecord, type CacheSnapshot, type SearchResult, type TrakBackend } from "@trak/core";

import { runGrep, __resetGrepWarnings } from "./grep.js";
import type { CacheContext } from "../cache-store.js";

let rootDir: string;
let store: CacheStore;
let cache: CacheContext;

const records: CacheRecord[] = [
  {
    path: "jobs/found/stripe-sbe",
    type: "notion:database-row",
    title: "Senior Backend Engineer",
    fields: { company: "Stripe" },
  },
  {
    path: "profile/resume",
    type: "notion:page",
    title: "resume",
    body: "Senior python engineer.",
  },
];

beforeEach(() => {
  rootDir = mkdtempSync(join(tmpdir(), "trak-grep-test-"));
  store = new CacheStore({ rootDir, backend: "test", workspace: "ws1" });
  cache = { store, config: { enabled: true, ttlSeconds: 60 } };
  __resetGrepWarnings();
});

afterEach(() => {
  rmSync(rootDir, { recursive: true, force: true });
});

type FakePlugin = TrakBackend & { searchCalls: number; snapshotCalls: number };

function fakePlugin(opts: {
  search?: (q: string, s: string) => Promise<SearchResult[]>;
  snapshot?: (path?: string) => Promise<CacheSnapshot>;
}): FakePlugin {
  const plugin = {
    searchCalls: 0,
    snapshotCalls: 0,
    authenticate: async () => {},
    write: async () => {},
    read: async () => ({}),
    delete: async () => {},
    search: async (q: string, s: string) => {
      plugin.searchCalls++;
      return opts.search ? opts.search(q, s) : [];
    },
    move: async () => {},
    stat: async () => ({ path: "", type: "" }),
    mkdir: async () => {},
    tree: async () => ({ name: "/", path: "", type: "root" }),
  } as FakePlugin;

  if (opts.snapshot) {
    plugin.snapshot = async (p?: string) => {
      plugin.snapshotCalls++;
      return opts.snapshot!(p);
    };
  }

  return plugin;
}

describe("runGrep cache hit (fresh)", () => {
  test("serves results from cache without calling search", async () => {
    store.put("", records, 60);
    const plugin = fakePlugin({
      search: async () => {
        throw new Error("should not be called");
      },
      snapshot: async () => records,
    });

    const outcome = await runGrep(plugin, cache, "stripe", "", { backendName: "test" });
    if ("strictStale" in outcome) throw new Error("unexpected stale");
    expect(plugin.searchCalls).toBe(0);
    expect(outcome.stale).toBe(false);
    expect(outcome.results.map((r) => r.path)).toEqual(["jobs/found/stripe-sbe"]);
  });
});

describe("runGrep cache hit (stale)", () => {
  test("serves stale results with stale flag set", async () => {
    let now = 1_000_000;
    const staleStore = new CacheStore({ rootDir, backend: "test", workspace: "ws1", now: () => now });
    const staleCache: CacheContext = { store: staleStore, config: { enabled: true, ttlSeconds: 60 } };
    staleStore.put("", records, 60);
    now += 120 * 1000; // past TTL

    const plugin = fakePlugin({
      search: async () => {
        throw new Error("should not be called");
      },
      snapshot: async () => records,
    });

    const outcome = await runGrep(plugin, staleCache, "stripe", "", { backendName: "test" });
    if ("strictStale" in outcome) throw new Error("unexpected strictStale");
    expect(outcome.stale).toBe(true);
    expect(outcome.results).toHaveLength(1);
    expect(plugin.searchCalls).toBe(0);
  });

  test("--strict on stale returns strictStale outcome", async () => {
    let now = 1_000_000;
    const staleStore = new CacheStore({ rootDir, backend: "test", workspace: "ws1", now: () => now });
    const staleCache: CacheContext = { store: staleStore, config: { enabled: true, ttlSeconds: 60 } };
    staleStore.put("", records, 60);
    now += 120 * 1000;

    const plugin = fakePlugin({ snapshot: async () => records });

    const outcome = await runGrep(plugin, staleCache, "stripe", "", { strict: true, backendName: "test" });
    expect("strictStale" in outcome).toBe(true);
    if ("strictStale" in outcome) expect(outcome.scope).toBe("");
    expect(plugin.searchCalls).toBe(0);
  });
});

describe("runGrep cache miss", () => {
  test("falls through to plugin.search and warms the cache", async () => {
    const plugin = fakePlugin({
      search: async () => [{ path: "jobs/found/x", matches: ["match"] }],
      snapshot: async () => records,
    });

    const outcome = await runGrep(plugin, cache, "stripe", "jobs/found", { backendName: "test" });
    if ("strictStale" in outcome) throw new Error("unexpected stale");
    expect(plugin.searchCalls).toBe(1);
    expect(plugin.snapshotCalls).toBe(1);
    expect(outcome.results).toEqual([{ path: "jobs/found/x", matches: ["match"] }]);

    // Cache should now be warmed
    expect(store.get("jobs/found").hit).toBe(true);
  });
});

describe("runGrep --refresh", () => {
  test("bypasses cache, calls plugin.search, and re-warms", async () => {
    store.put("", records, 60);
    const plugin = fakePlugin({
      search: async () => [{ path: "live/result", matches: ["live"] }],
      snapshot: async () => records,
    });

    const outcome = await runGrep(plugin, cache, "stripe", "", { refresh: true, backendName: "test" });
    if ("strictStale" in outcome) throw new Error("unexpected stale");
    expect(plugin.searchCalls).toBe(1);
    expect(plugin.snapshotCalls).toBe(1);
    expect(outcome.results).toEqual([{ path: "live/result", matches: ["live"] }]);
    expect(outcome.stale).toBe(false);
  });
});

describe("runGrep snapshot-less plugin", () => {
  test("warns once per process and falls through to live search", async () => {
    const errSpy = spyOn(console, "error").mockImplementation(() => {});
    const plugin = fakePlugin({
      search: async () => [{ path: "live", matches: ["m"] }],
      // no snapshot
    });

    const o1 = await runGrep(plugin, cache, "x", "", { backendName: "linear" });
    const o2 = await runGrep(plugin, cache, "y", "", { backendName: "linear" });

    if ("strictStale" in o1 || "strictStale" in o2) throw new Error("unexpected");
    expect(plugin.searchCalls).toBe(2);
    expect(errSpy).toHaveBeenCalledTimes(1);
    const msg = errSpy.mock.calls[0]?.[0] as string;
    expect(msg).toContain("linear");
    expect(msg).toContain("snapshot");

    errSpy.mockRestore();
  });
});

describe("runGrep cache disabled", () => {
  test("calls plugin.search directly, never touches cache", async () => {
    const disabledCache: CacheContext = { store, config: { enabled: false, ttlSeconds: 60 } };
    const plugin = fakePlugin({
      search: async () => [{ path: "p", matches: ["m"] }],
      snapshot: async () => {
        throw new Error("should not be called");
      },
    });

    const outcome = await runGrep(plugin, disabledCache, "x", "", { backendName: "test" });
    if ("strictStale" in outcome) throw new Error("unexpected stale");
    expect(plugin.searchCalls).toBe(1);
    expect(plugin.snapshotCalls).toBe(0);
    expect(store.get("").hit).toBe(false);
  });
});
