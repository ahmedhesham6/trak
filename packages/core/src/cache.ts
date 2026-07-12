import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

import type { CacheConfig, CacheRecord, CacheSnapshot } from "./index.js";

export const DEFAULT_TTL_SECONDS = 900;
export const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;

export interface CacheMeta {
  scope: string;
  fetchedAt: number;
  ttlSeconds: number;
  recordCount: number;
}

export type CacheGetResult =
  | { hit: false }
  | {
      hit: true;
      stale: boolean;
      records: CacheSnapshot;
      fetchedAt: number;
      scope: string;
      ttlSeconds: number;
    };

export interface CacheStatusEntry {
  scope: string;
  fetchedAt: number;
  ageSeconds: number;
  stale: boolean;
  recordCount: number;
  sizeBytes: number;
}

export interface CacheStoreOptions {
  rootDir: string;
  backend: string;
  workspace: string;
  now?: () => number;
  maxBytes?: number;
}

/**
 * On-disk cache for searchable plugin snapshots. Keyed by backend + workspace + scope.
 * Each entry is a JSONL file of CacheRecord plus a sibling .meta.json. Atomic writes.
 */
export class CacheStore {
  private readonly rootDir: string;
  private readonly backend: string;
  private readonly workspace: string;
  private readonly now: () => number;
  private readonly maxBytes: number;

  constructor(opts: CacheStoreOptions) {
    this.rootDir = opts.rootDir;
    this.backend = opts.backend;
    this.workspace = opts.workspace;
    this.now = opts.now ?? (() => Date.now());
    this.maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  }

  /** Directory holding all cache entries for the current backend+workspace. */
  private dir(): string {
    return join(this.rootDir, this.backend, this.workspace);
  }

  private ensureDir(): void {
    mkdirSync(this.rootDir, { recursive: true, mode: 0o700 });
    mkdirSync(this.dir(), { recursive: true, mode: 0o700 });
  }

  /** Stable hash of a scope string for the on-disk filename. */
  private scopeHash(scope: string): string {
    return createHash("sha256").update(normalizeScope(scope)).digest("hex").slice(0, 16);
  }

  private dataPath(scope: string): string {
    return join(this.dir(), `${this.scopeHash(scope)}.jsonl`);
  }

  private metaPath(scope: string): string {
    return join(this.dir(), `${this.scopeHash(scope)}.meta.json`);
  }

  /** Write records + meta atomically (tmpfile + rename). Evicts oldest entries to fit cap. */
  put(scope: string, records: CacheSnapshot, ttlSeconds: number = DEFAULT_TTL_SECONDS): void {
    this.ensureDir();

    const normScope = normalizeScope(scope);
    const body = records.map((r) => JSON.stringify(r)).join("\n") + (records.length > 0 ? "\n" : "");
    const meta: CacheMeta = {
      scope: normScope,
      fetchedAt: this.now(),
      ttlSeconds,
      recordCount: records.length,
    };

    const incomingSize = Buffer.byteLength(body, "utf-8");
    this.evictForIncoming(scope, incomingSize);

    const dataTmp = `${this.dataPath(scope)}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
    const metaTmp = `${this.metaPath(scope)}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

    writeFileSync(dataTmp, body, { encoding: "utf-8", mode: 0o600 });
    writeFileSync(metaTmp, JSON.stringify(meta) + "\n", { encoding: "utf-8", mode: 0o600 });

    renameSync(dataTmp, this.dataPath(scope));
    renameSync(metaTmp, this.metaPath(scope));
  }

  /**
   * Look up the smallest cached scope that covers the requested scope.
   * Returns the records and a freshness flag.
   */
  get(scope: string): CacheGetResult {
    const candidates = this.coveringEntries(scope);
    if (candidates.length === 0) return { hit: false };

    // Smallest covering scope wins (longest scope string).
    candidates.sort((a, b) => b.scope.length - a.scope.length);
    const chosen = candidates[0];

    const data = this.readRecords(chosen.scope);
    const ageSeconds = (this.now() - chosen.fetchedAt) / 1000;
    const stale = ageSeconds > chosen.ttlSeconds;

    return {
      hit: true,
      stale,
      records: data,
      fetchedAt: chosen.fetchedAt,
      scope: chosen.scope,
      ttlSeconds: chosen.ttlSeconds,
    };
  }

  /** Remove all entries whose scope is contained by `scope` (or all if scope omitted). */
  invalidate(scope?: string): void {
    const dir = this.dir();
    if (!existsSync(dir)) return;

    if (scope === undefined) {
      rmSync(dir, { recursive: true, force: true });
      return;
    }

    for (const meta of this.listMeta()) {
      if (scopeContains(scope, meta.scope) || scopeContains(meta.scope, scope)) {
        this.remove(meta.scope);
      }
    }
  }

  status(): CacheStatusEntry[] {
    const now = this.now();
    return this.listMeta()
      .map((meta) => {
        const dataPath = this.dataPath(meta.scope);
        const sizeBytes = existsSync(dataPath) ? statSync(dataPath).size : 0;
        const ageSeconds = (now - meta.fetchedAt) / 1000;
        return {
          scope: meta.scope,
          fetchedAt: meta.fetchedAt,
          ageSeconds,
          stale: ageSeconds > meta.ttlSeconds,
          recordCount: meta.recordCount,
          sizeBytes,
        };
      })
      .sort((a, b) => a.scope.localeCompare(b.scope));
  }

  // ── internals ──

  private remove(scope: string): void {
    rmSync(this.dataPath(scope), { force: true });
    rmSync(this.metaPath(scope), { force: true });
  }

  private listMeta(): CacheMeta[] {
    const dir = this.dir();
    if (!existsSync(dir)) return [];
    const out: CacheMeta[] = [];
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".meta.json")) continue;
      try {
        const raw = readFileSync(join(dir, file), "utf-8");
        out.push(JSON.parse(raw) as CacheMeta);
      } catch {
        // Skip unreadable meta files
      }
    }
    return out;
  }

  private coveringEntries(scope: string): CacheMeta[] {
    return this.listMeta().filter((m) => scopeContains(m.scope, scope));
  }

  private readRecords(scope: string): CacheSnapshot {
    let raw: string;
    try {
      raw = readFileSync(this.dataPath(scope), "utf-8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
    if (raw.length === 0) return [];
    const out: CacheRecord[] = [];
    for (const line of raw.split("\n")) {
      if (line.length === 0) continue;
      out.push(JSON.parse(line) as CacheRecord);
    }
    return out;
  }

  /** Total on-disk size of all .jsonl entries. */
  private totalSize(): number {
    const dir = this.dir();
    if (!existsSync(dir)) return 0;
    let total = 0;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".jsonl")) continue;
      total += statSync(join(dir, file)).size;
    }
    return total;
  }

  /**
   * Evict oldest entries (excluding the scope being written) until incoming fits under cap.
   */
  private evictForIncoming(incomingScope: string, incomingSize: number): void {
    const dir = this.dir();
    if (!existsSync(dir)) return;

    // Replacing the same scope frees its existing size first.
    const incomingPath = this.dataPath(incomingScope);
    const replacedSize = existsSync(incomingPath) ? statSync(incomingPath).size : 0;

    let projected = this.totalSize() - replacedSize + incomingSize;
    if (projected <= this.maxBytes) return;

    const metas = this.listMeta()
      .filter((m) => m.scope !== incomingScope)
      .sort((a, b) => a.fetchedAt - b.fetchedAt);

    for (const m of metas) {
      if (projected <= this.maxBytes) break;
      const dataPath = this.dataPath(m.scope);
      const size = existsSync(dataPath) ? statSync(dataPath).size : 0;
      this.remove(m.scope);
      projected -= size;
    }
  }
}

/**
 * Normalize a scope path: strip leading and trailing slashes so that
 * `"jobs"`, `"jobs/"`, `"/jobs"`, and `"/jobs/"` all become `"jobs"`. The
 * empty/root scope stays `""`.
 */
export function normalizeScope(scope: string): string {
  if (!scope) return "";
  let s = scope;
  while (s.startsWith("/")) s = s.slice(1);
  while (s.endsWith("/")) s = s.slice(0, -1);
  return s;
}

/**
 * Returns true if `outer` contains (or equals) `inner` as a path scope.
 * `""` (root) contains everything. `"jobs"` contains `"jobs/found"` but not `"profile"`.
 * Both arguments are normalized first (trailing/leading slashes are ignored).
 */
export function scopeContains(outer: string, inner: string): boolean {
  const o = normalizeScope(outer);
  const i = normalizeScope(inner);
  if (o === i) return true;
  if (o === "") return true;
  return i.startsWith(o + "/");
}

/**
 * Stable identifier for the workspace, derived from the backend's config blob.
 * Hashes JSON-stable representation so different orderings produce the same key.
 */
export function workspaceKeyFromConfig(backendConfig: unknown): string {
  const stable = stableStringify(backendConfig);
  return createHash("sha256").update(stable).digest("hex").slice(0, 16);
}

export interface ResolvedCacheConfig {
  enabled: boolean;
  ttlSeconds: number;
}

/** Apply defaults to the optional cache section of TrakConfig. */
export function resolveCacheConfig(cfg: CacheConfig | undefined): ResolvedCacheConfig {
  return {
    enabled: cfg?.enabled ?? true,
    ttlSeconds: cfg?.ttlSeconds ?? DEFAULT_TTL_SECONDS,
  };
}

function stableStringify(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k])).join(",") + "}";
}
