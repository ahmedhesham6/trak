import { join } from "path";
import { homedir } from "os";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";

const SLUG_MAP_PATH = join(homedir(), ".trak", "slugs.json");

/** Bidirectional map between human-readable slugs and Linear issue IDs. */
export class SlugMap {
  private slugToId: Map<string, string>;
  private idToSlug: Map<string, string>;
  private dirty = false;

  constructor() {
    this.slugToId = new Map();
    this.idToSlug = new Map();
    this.load();
  }

  /** Get Linear issue ID by slug. */
  getId(slug: string): string | undefined {
    return this.slugToId.get(slug);
  }

  /** Get slug by Linear issue ID. */
  getSlug(id: string): string | undefined {
    return this.idToSlug.get(id);
  }

  /** Store a slug → id mapping. Call flush() to persist. */
  set(slug: string, id: string): void {
    const oldSlug = this.idToSlug.get(id);
    if (oldSlug === slug && this.slugToId.get(slug) === id) return; // no-op
    if (oldSlug && oldSlug !== slug) {
      this.slugToId.delete(oldSlug);
    }
    this.slugToId.set(slug, id);
    this.idToSlug.set(id, slug);
    this.dirty = true;
  }

  /** Remove a mapping by slug. Call flush() to persist. */
  remove(slug: string): void {
    const id = this.slugToId.get(slug);
    if (!id) return;
    this.idToSlug.delete(id);
    this.slugToId.delete(slug);
    this.dirty = true;
  }

  /** Write to disk if anything changed. */
  flush(): void {
    if (!this.dirty) return;
    const dir = join(homedir(), ".trak");
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const obj: Record<string, string> = {};
    for (const [slug, id] of this.slugToId) {
      obj[slug] = id;
    }
    writeFileSync(SLUG_MAP_PATH, JSON.stringify(obj, null, 2) + "\n", "utf-8");
    this.dirty = false;
  }

  /** Compute a slug from a title. */
  static slugify(title: string): string {
    return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  }

  private load(): void {
    try {
      if (existsSync(SLUG_MAP_PATH)) {
        const raw = JSON.parse(readFileSync(SLUG_MAP_PATH, "utf-8"));
        for (const [slug, id] of Object.entries(raw)) {
          this.slugToId.set(slug, id as string);
          this.idToSlug.set(id as string, slug);
        }
      }
    } catch {
      // Start fresh if corrupted
    }
  }
}
