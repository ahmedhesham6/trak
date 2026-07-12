import { join } from "path";
import { homedir } from "os";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";

const SLUG_MAP_PATH = join(homedir(), ".trak", "notion-slugs.json");

/** Bidirectional map between human-readable slugs and Notion page IDs. */
export class SlugMap {
  private slugToId: Map<string, string>;
  private idToSlug: Map<string, string>;
  private dirty = false;

  constructor() {
    this.slugToId = new Map();
    this.idToSlug = new Map();
    this.load();
  }

  getId(slug: string): string | undefined {
    return this.slugToId.get(slug);
  }

  getSlug(id: string): string | undefined {
    return this.idToSlug.get(id);
  }

  set(slug: string, id: string): void {
    const oldSlug = this.idToSlug.get(id);
    if (oldSlug === slug && this.slugToId.get(slug) === id) return;
    if (oldSlug && oldSlug !== slug) {
      this.slugToId.delete(oldSlug);
    }
    this.slugToId.set(slug, id);
    this.idToSlug.set(id, slug);
    this.dirty = true;
  }

  remove(slug: string): void {
    const id = this.slugToId.get(slug);
    if (!id) return;
    this.idToSlug.delete(id);
    this.slugToId.delete(slug);
    this.dirty = true;
  }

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
