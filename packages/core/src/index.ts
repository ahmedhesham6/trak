export {
  JobDetailsSchema,
  PipelineStageSchema,
  validateJobDetails,
  type JobDetails,
  type PipelineStage,
  type ValidationResult,
} from "./schemas.js";

export {
  CacheStore,
  scopeContains,
  normalizeScope,
  workspaceKeyFromConfig,
  resolveCacheConfig,
  DEFAULT_TTL_SECONDS,
  DEFAULT_MAX_BYTES,
  type CacheMeta,
  type CacheGetResult,
  type CacheStatusEntry,
  type CacheStoreOptions,
  type ResolvedCacheConfig,
} from "./cache.js";

export { extractSnippet, SNIPPET_WINDOW } from "./search.js";

export interface WriteOpts {
  append?: boolean;
}

export interface MoveMetadata {
  reason?: string;
}

export interface StatResult {
  path: string;
  type: string;
  createdAt?: string;
  updatedAt?: string;
  reason?: string;
  [key: string]: unknown;
}

export interface ListItem {
  name: string;
  path: string;
  type: string;
}

export interface TreeNode {
  name: string;
  path: string;
  type: string;
  children?: TreeNode[];
}

export interface SearchResult {
  path: string;
  matches: string[];
}

export interface CacheRecord {
  path: string;
  type: string;
  title?: string;
  body?: string;
  fields?: Record<string, unknown>;
}

export type CacheSnapshot = CacheRecord[];

export interface CacheConfig {
  enabled?: boolean;
  ttlSeconds?: number;
}

export interface TrakConfig {
  backend: string;
  mappings: Record<string, string>;
  cache?: CacheConfig;
  [backendName: string]: unknown;
}

export type PluginFactory = () => TrakBackend;
export type PluginRegistry = Record<string, PluginFactory>;

export interface TrakBackend {
  authenticate(credentials: Record<string, string>): Promise<void>;
  scaffold?(): Promise<void>;
  write(path: string, type: string, data: unknown, opts: WriteOpts): Promise<string | void>;
  read(path: string, type: string): Promise<unknown>;
  delete(path: string, type: string): Promise<void>;
  search(query: string, scope: string): Promise<SearchResult[]>;
  move(from: string, to: string, type: string, metadata: MoveMetadata): Promise<void>;
  stat(path: string, type: string): Promise<StatResult>;
  mkdir(path: string): Promise<void>;
  tree(path?: string): Promise<TreeNode>;
  snapshot?(path?: string): Promise<CacheSnapshot>;
}
