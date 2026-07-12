import { extractSnippet, normalizeScope, scopeContains, type CacheRecord, type ListItem, type SearchResult } from "@trak/core";
import type { CacheContext } from "./cache-store.js";

/**
 * Match `query` against cached records under `scope` and return SearchResult[]
 * shaped identically to plugin.search(). Job rows match title and string fields
 * (raw values returned). Body-bearing records (child pages, profile docs)
 * match body text and return a ~60-char snippet.
 */
export function matchRecords(records: CacheRecord[], query: string, scope: string): SearchResult[] {
  const lower = query.toLowerCase();
  const normScope = normalizeScope(scope);
  const out: SearchResult[] = [];

  for (const record of records) {
    if (!scopeContains(normScope, record.path)) continue;
    const matches = matchSingle(record, query, lower);
    if (matches.length > 0) out.push({ path: record.path, matches });
  }

  return out;
}

function matchSingle(record: CacheRecord, query: string, lower: string): string[] {
  const matches: string[] = [];

  if (isRowType(record.type)) {
    if (record.title && record.title.toLowerCase().includes(lower)) {
      matches.push(record.title);
    }
    if (record.fields) {
      for (const value of Object.values(record.fields)) {
        if (typeof value === "string" && value.toLowerCase().includes(lower)) {
          matches.push(value);
        } else if (Array.isArray(value)) {
          for (const v of value) {
            if (typeof v === "string" && v.toLowerCase().includes(lower)) {
              matches.push(v);
            }
          }
        }
      }
    }
    return matches;
  }

  if (record.body) {
    const snippet = extractSnippet(record.body, query, lower);
    if (snippet !== null) {
      matches.push(snippet);
      return matches;
    }
  }
  if (record.title && record.title.toLowerCase().includes(lower)) {
    matches.push(record.title);
  }

  return matches;
}

function isRowType(type: string): boolean {
  return type.endsWith(":database-row") || type.endsWith(":issue") || type.endsWith(":row");
}

/**
 * Find an exact-path record inside the smallest covering cache scope. Returns
 * null on cache miss or when the scope is cached but the exact record isn't.
 */
export function findRecordInCache(
  cache: CacheContext,
  path: string,
): { record: CacheRecord; stale: boolean } | null {
  if (!cache.config.enabled) return null;
  const hit = cache.store.get(path);
  if (!hit.hit) return null;
  const target = normalizeScope(path);
  const record = hit.records.find((r) => normalizeScope(r.path) === target);
  if (!record) return null;
  return { record, stale: hit.stale };
}

/**
 * Derive immediate children of `scope` from cached records covering it. Returns
 * null on cache miss. Empty list with hit=true is a valid "no children" answer.
 *
 * Leaf children get the record's stored type; intermediate directories get
 * `"directory"` since cache snapshots only carry leaf records.
 */
export function listChildrenFromCache(
  cache: CacheContext,
  scope: string,
): { items: ListItem[]; stale: boolean } | null {
  if (!cache.config.enabled) return null;
  const hit = cache.store.get(scope);
  if (!hit.hit) return null;

  const norm = normalizeScope(scope);
  const prefix = norm ? norm + "/" : "";
  const seen = new Map<string, ListItem>();

  for (const record of hit.records) {
    const recPath = normalizeScope(record.path);
    if (prefix) {
      if (!recPath.startsWith(prefix)) continue;
    } else if (!recPath) {
      continue;
    }
    const rest = recPath.slice(prefix.length);
    if (!rest) continue;
    const slash = rest.indexOf("/");
    const name = slash === -1 ? rest : rest.slice(0, slash);
    if (seen.has(name)) continue;
    const childPath = prefix + name;
    const isLeaf = slash === -1;
    seen.set(name, {
      name,
      path: childPath,
      type: isLeaf ? record.type : "directory",
    });
  }

  return { items: Array.from(seen.values()), stale: hit.stale };
}

/** Body-bearing leaf types whose `read()` payload equals the cached record's body. */
const BODY_TYPES = new Set([
  "notion:page",
  "notion:child-page",
  "linear:document",
  "linear:issue-doc",
  "linear:comment",
]);

export function isBodyType(type: string): boolean {
  return BODY_TYPES.has(type);
}
