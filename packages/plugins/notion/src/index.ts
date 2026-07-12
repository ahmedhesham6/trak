import {
  extractSnippet,
  type TrakBackend,
  type WriteOpts,
  type MoveMetadata,
  type StatResult,
  type SearchResult,
  type TreeNode,
  type ListItem,
  type CacheSnapshot,
  type CacheRecord,
} from "@trak/core";
import { type NotionContext, initClient, getAllBlocks, clearPageBody, findChildPage } from "./client.js";
import { SlugMap } from "./slug-map.js";
import { jobToProperties, propertiesToJob, mdToBlocks, blocksToMarkdown } from "./serialization.js";
import { parsePath, PIPELINE_STAGES, STAGE_TO_SELECT_NAME, SELECT_NAME_TO_STAGE, DOC_PREFIX, PROFILE_DOCUMENTS, PROP } from "./constants.js";
import { scaffold as scaffoldAll, ensureProfileDocuments } from "./scaffold.js";

export { defaultMappings } from "./mappings.js";

export class NotionBackend implements TrakBackend {
  private ctx!: NotionContext;
  private workspacePageId?: string;

  async authenticate(credentials: Record<string, string>): Promise<void> {
    this.workspacePageId = credentials.workspacePageId;
    this.ctx = await initClient(credentials);
    process.on("exit", () => this.ctx.slugs.flush());
  }

  async scaffold(): Promise<void> {
    if (!this.workspacePageId) {
      throw new Error("workspacePageId is required for scaffolding");
    }
    const { databaseId, profilePageId } = await scaffoldAll(this.ctx, this.workspacePageId);
    this.ctx.databaseId = databaseId;
    this.ctx.profilePageId = profilePageId;
    // Return IDs so init can save them — caller reads from ctx after scaffold
  }

  /** Expose context for init to read scaffolded IDs. */
  getScaffoldedIds(): { databaseId: string; profilePageId: string } {
    return { databaseId: this.ctx.databaseId, profilePageId: this.ctx.profilePageId };
  }

  async write(path: string, type: string, data: unknown, opts: WriteOpts): Promise<string | void> {
    const parsed = parsePath(path);

    if (type === "notion:page") {
      await writeProfilePage(this.ctx, parsed.subDoc!, data as string);
      return;
    }

    if (type === "notion:database-row") {
      const slug = await writeJob(this.ctx, path, data, opts);
      return slug;
    }

    if (type === "notion:child-page") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid child page path: ${path}`);
      }
      const isDoc = parsed.isDoc ?? false;
      await writeChildPage(this.ctx, parsed.identifier, parsed.subDoc, isDoc, data as string, opts);
      return;
    }

    throw new Error(`Unsupported type for write: ${type}`);
  }

  async read(path: string, type: string): Promise<unknown> {
    const parsed = parsePath(path);

    // Directory listings
    if (parsed.root === "profile" && !parsed.subDoc) {
      return listProfileDocuments(this.ctx);
    }

    if (parsed.root === "jobs" && !parsed.stage) {
      return listPipelineStages();
    }

    if (parsed.root === "jobs" && parsed.stage && !parsed.identifier) {
      return listIssuesInStage(this.ctx, parsed.stage);
    }

    if (parsed.root === "jobs" && parsed.identifier && !parsed.subDoc && !parsed.isDoc) {
      return readJob(this.ctx, path);
    }

    // Item reads
    if (type === "notion:page") {
      return readProfilePage(this.ctx, parsed.subDoc!);
    }

    if (type === "notion:database-row") {
      return readJob(this.ctx, path);
    }

    if (type === "notion:child-page") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid child page path: ${path}`);
      }
      return readChildPage(this.ctx, parsed.identifier, parsed.subDoc, parsed.isDoc ?? false);
    }

    throw new Error(`Unsupported type for read: ${type}`);
  }

  async delete(path: string, type: string): Promise<void> {
    const parsed = parsePath(path);

    if (type === "notion:page") {
      await deleteProfilePage(this.ctx, parsed.subDoc!);
      return;
    }

    if (type === "notion:database-row") {
      await deleteJob(this.ctx, path);
      return;
    }

    if (type === "notion:child-page") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid child page path: ${path}`);
      }
      await deleteChildPage(this.ctx, parsed.identifier, parsed.subDoc, parsed.isDoc ?? false);
      return;
    }

    throw new Error(`Unsupported type for delete: ${type}`);
  }

  async search(query: string, scope: string): Promise<SearchResult[]> {
    const results: SearchResult[] = [];
    const parsed = scope ? parsePath(scope) : null;

    if (!parsed || parsed.root === "jobs") {
      const jobResults = await searchJobs(this.ctx, query, scope);
      results.push(...jobResults);

      const childResults = await searchChildPages(this.ctx, query, scope);
      results.push(...childResults);
    }

    if (!parsed || parsed.root === "profile") {
      const profileResults = await searchProfileDocs(this.ctx, query);
      results.push(...profileResults);
    }

    return results;
  }

  async move(from: string, to: string, type: string, metadata: MoveMetadata): Promise<void> {
    await moveJob(this.ctx, from, to, metadata);
  }

  async stat(path: string, type: string): Promise<StatResult> {
    if (type === "notion:database-row") {
      return statJob(this.ctx, path);
    }
    throw new Error(`Unsupported type for stat: ${type}`);
  }

  async mkdir(path: string): Promise<void> {
    const parsed = parsePath(path);
    if (parsed.root === "profile") return;
    if (parsed.root === "jobs") return;
    throw new Error(`Cannot create directory: ${path}`);
  }

  async tree(path?: string): Promise<TreeNode> {
    if (!path || path === "" || path === "/") {
      return buildFullTree(this.ctx);
    }

    const parsed = parsePath(path);

    if (parsed.root === "profile") {
      return buildProfileTree(this.ctx);
    }

    if (parsed.root === "jobs" && parsed.stage && parsed.identifier) {
      return buildJobTree(this.ctx, parsed.stage, parsed.identifier);
    }

    if (parsed.root === "jobs" && parsed.stage) {
      return buildStageTree(this.ctx, parsed.stage);
    }

    if (parsed.root === "jobs") {
      return buildJobsTree(this.ctx);
    }

    throw new Error(`Invalid tree path: ${path}`);
  }

  async snapshot(path?: string): Promise<CacheSnapshot> {
    if (!path || path === "" || path === "/") {
      const [jobs, profile] = await Promise.all([
        snapshotAllJobs(this.ctx),
        snapshotProfile(this.ctx),
      ]);
      return [...jobs, ...profile];
    }

    const parsed = parsePath(path);

    if (parsed.root === "profile") {
      return snapshotProfile(this.ctx);
    }

    if (parsed.root === "jobs" && parsed.stage && parsed.identifier) {
      return snapshotJob(this.ctx, parsed.stage, parsed.identifier);
    }

    if (parsed.root === "jobs" && parsed.stage) {
      return snapshotStage(this.ctx, parsed.stage);
    }

    if (parsed.root === "jobs") {
      return snapshotAllJobs(this.ctx);
    }

    throw new Error(`Invalid snapshot path: ${path}`);
  }
}

// ── Job CRUD (tasks 4.1-4.3) ──

async function writeJob(
  ctx: NotionContext,
  path: string,
  data: unknown,
  opts: WriteOpts,
): Promise<string | undefined> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const payload = (typeof data === "string" ? { title: slug, description: data } : data) as Record<string, unknown>;
  const properties = jobToProperties(payload as any);

  // Set the Stage property based on the path
  if (parsed.stage) {
    const stageName = STAGE_TO_SELECT_NAME[parsed.stage];
    if (stageName) {
      properties[PROP.STAGE] = { select: { name: stageName } };
    }
  }

  const description = (payload.description as string) || "";
  const blocks = mdToBlocks(description);

  const existingPageId = await findJobPageId(ctx, slug);

  if (existingPageId) {
    if (opts.append) {
      // Append blocks to existing page body
      if (blocks.length > 0) {
        await ctx.client.blocks.children.append({
          block_id: existingPageId,
          children: blocks as any,
        });
      }
    } else {
      // Update properties
      await ctx.client.pages.update({
        page_id: existingPageId,
        properties: properties as any,
      });
      // Replace body
      await clearPageBody(ctx.client, existingPageId);
      if (blocks.length > 0) {
        await ctx.client.blocks.children.append({
          block_id: existingPageId,
          children: blocks as any,
        });
      }
    }

    // Update slug map in case title changed
    const title = payload.title as string || slug;
    const company = payload.company as string;
    const fullTitle = company ? `${company} — ${title}` : title;
    const newSlug = SlugMap.slugify(fullTitle);
    if (newSlug !== slug) {
      ctx.slugs.remove(slug);
      ctx.slugs.set(newSlug, existingPageId);
    }
    return newSlug !== slug ? newSlug : slug;
  } else {
    // Create new database row
    const response = await ctx.client.pages.create({
      parent: { type: "database_id", database_id: ctx.databaseId },
      properties: properties as any,
      children: blocks as any,
    });

    const title = payload.title as string || slug;
    const company = payload.company as string;
    const fullTitle = company ? `${company} — ${title}` : title;
    const newSlug = SlugMap.slugify(fullTitle);
    ctx.slugs.set(newSlug, response.id);
    return newSlug;
  }
}

async function readJob(ctx: NotionContext, path: string): Promise<unknown> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const pageId = await findJobPageId(ctx, slug);
  if (!pageId) throw new Error(`Job not found: ${slug}`);

  const page = await ctx.client.pages.retrieve({ page_id: pageId }) as any;
  const blocks = await getAllBlocks(ctx.client, pageId);

  const details = propertiesToJob(page.properties);
  details.description = blocksToMarkdown(blocks);

  return details;
}

async function deleteJob(ctx: NotionContext, path: string): Promise<void> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const pageId = await findJobPageId(ctx, slug);
  if (!pageId) throw new Error(`Job not found: ${slug}`);

  await ctx.client.pages.update({ page_id: pageId, archived: true });
  ctx.slugs.remove(slug);
}

// ── Child Page CRUD (tasks 4.4-4.6) ──

async function writeChildPage(
  ctx: NotionContext,
  jobSlug: string,
  name: string,
  isDoc: boolean,
  content: string,
  opts: WriteOpts,
): Promise<void> {
  const jobPageId = await findJobPageId(ctx, jobSlug);
  if (!jobPageId) throw new Error(`Job not found: ${jobSlug}`);

  const childTitle = isDoc ? `${DOC_PREFIX}${name}` : name;
  const blocks = mdToBlocks(content);

  const existingChildId = await findChildPage(ctx.client, jobPageId, childTitle);

  if (existingChildId) {
    if (opts.append) {
      if (blocks.length > 0) {
        await ctx.client.blocks.children.append({
          block_id: existingChildId,
          children: blocks as any,
        });
      }
    } else {
      await clearPageBody(ctx.client, existingChildId);
      if (blocks.length > 0) {
        await ctx.client.blocks.children.append({
          block_id: existingChildId,
          children: blocks as any,
        });
      }
    }
  } else {
    await ctx.client.pages.create({
      parent: { type: "page_id", page_id: jobPageId },
      properties: {
        title: { title: [{ text: { content: childTitle } }] },
      },
      children: blocks as any,
    });
  }
}

async function readChildPage(
  ctx: NotionContext,
  jobSlug: string,
  name: string,
  isDoc: boolean,
): Promise<string> {
  const jobPageId = await findJobPageId(ctx, jobSlug);
  if (!jobPageId) throw new Error(`Job not found: ${jobSlug}`);

  const childTitle = isDoc ? `${DOC_PREFIX}${name}` : name;
  const childId = await findChildPage(ctx.client, jobPageId, childTitle);
  if (!childId) throw new Error(`Child page not found: ${childTitle}`);

  const blocks = await getAllBlocks(ctx.client, childId);
  return blocksToMarkdown(blocks);
}

async function deleteChildPage(
  ctx: NotionContext,
  jobSlug: string,
  name: string,
  isDoc: boolean,
): Promise<void> {
  const jobPageId = await findJobPageId(ctx, jobSlug);
  if (!jobPageId) throw new Error(`Job not found: ${jobSlug}`);

  const childTitle = isDoc ? `${DOC_PREFIX}${name}` : name;
  const childId = await findChildPage(ctx.client, jobPageId, childTitle);
  if (!childId) throw new Error(`Child page not found: ${childTitle}`);

  await ctx.client.pages.update({ page_id: childId, archived: true });
}

// ── Profile Page CRUD (tasks 4.7-4.9) ──

async function writeProfilePage(ctx: NotionContext, name: string, content: string): Promise<void> {
  const childId = await findChildPage(ctx.client, ctx.profilePageId, name);
  const blocks = mdToBlocks(content);

  if (childId) {
    await clearPageBody(ctx.client, childId);
    if (blocks.length > 0) {
      await ctx.client.blocks.children.append({
        block_id: childId,
        children: blocks as any,
      });
    }
  } else {
    await ctx.client.pages.create({
      parent: { type: "page_id", page_id: ctx.profilePageId },
      properties: {
        title: { title: [{ text: { content: name } }] },
      },
      children: blocks as any,
    });
  }
}

async function readProfilePage(ctx: NotionContext, name: string): Promise<string> {
  const childId = await findChildPage(ctx.client, ctx.profilePageId, name);
  if (!childId) throw new Error(`Profile page not found: ${name}`);

  const blocks = await getAllBlocks(ctx.client, childId);
  return blocksToMarkdown(blocks);
}

async function deleteProfilePage(ctx: NotionContext, name: string): Promise<void> {
  const childId = await findChildPage(ctx.client, ctx.profilePageId, name);
  if (!childId) throw new Error(`Profile page not found: ${name}`);

  await ctx.client.pages.update({ page_id: childId, archived: true });
}

// ── Navigation & Search (tasks 5.1-5.7) ──

async function listIssuesInStage(ctx: NotionContext, stage: string): Promise<ListItem[]> {
  const stageName = STAGE_TO_SELECT_NAME[stage];
  if (!stageName) return [];

  const response = await ctx.client.databases.query({
    database_id: ctx.databaseId,
    filter: {
      property: PROP.STAGE,
      select: { equals: stageName },
    },
  });

  const items: ListItem[] = [];
  const seen = new Set<string>();

  for (const page of response.results) {
    const p = page as any;
    const title = p.properties?.[PROP.TITLE]?.title?.map((t: any) => t.plain_text).join("") || "";
    const slug = SlugMap.slugify(title);
    ctx.slugs.set(slug, page.id);
    if (seen.has(slug)) continue;
    seen.add(slug);
    items.push({
      name: slug,
      path: `jobs/${stage}/${slug}`,
      type: "notion:database-row",
    });
  }

  return items;
}

async function listSubDocuments(
  ctx: NotionContext,
  jobSlug: string,
  basePath: string,
): Promise<{ comments: ListItem[]; docs: ListItem[] }> {
  const jobPageId = await findJobPageId(ctx, jobSlug);
  if (!jobPageId) return { comments: [], docs: [] };

  const blocks = await getAllBlocks(ctx.client, jobPageId);
  const comments: ListItem[] = [];
  const docs: ListItem[] = [];

  for (const block of blocks) {
    if (block.type !== "child_page") continue;
    const title = block.child_page?.title || "";

    if (title.startsWith(DOC_PREFIX)) {
      const docName = title.slice(DOC_PREFIX.length);
      docs.push({
        name: docName,
        path: `${basePath}/docs/${docName}`,
        type: "notion:child-page",
      });
    } else {
      comments.push({
        name: title,
        path: `${basePath}/${title}`,
        type: "notion:child-page",
      });
    }
  }

  return { comments, docs };
}

async function listProfileDocuments(ctx: NotionContext): Promise<ListItem[]> {
  const blocks = await getAllBlocks(ctx.client, ctx.profilePageId);
  const items: ListItem[] = [];

  for (const block of blocks) {
    if (block.type !== "child_page") continue;
    const title = block.child_page?.title || "";
    items.push({
      name: title,
      path: `profile/${title}`,
      type: "notion:page",
    });
  }

  return items;
}

async function searchJobs(
  ctx: NotionContext,
  query: string,
  scope: string,
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const parsed = scope ? parsePath(scope) : null;
  const lowerQuery = query.toLowerCase();

  // Build filter
  const filters: any[] = [];
  if (parsed?.stage) {
    const stageName = STAGE_TO_SELECT_NAME[parsed.stage];
    if (stageName) {
      filters.push({
        property: PROP.STAGE,
        select: { equals: stageName },
      });
    }
  }

  // Search by title
  filters.push({
    or: [
      { property: PROP.TITLE, title: { contains: query } },
      { property: PROP.COMPANY, rich_text: { contains: query } },
    ],
  });

  const response = await ctx.client.databases.query({
    database_id: ctx.databaseId,
    filter: filters.length === 1 ? filters[0] : { and: filters },
  });

  for (const page of response.results) {
    const p = page as any;
    const title = p.properties?.[PROP.TITLE]?.title?.map((t: any) => t.plain_text).join("") || "";
    const company = p.properties?.[PROP.COMPANY]?.rich_text?.map((t: any) => t.plain_text).join("") || "";
    const stage = p.properties?.[PROP.STAGE]?.select?.name || "";
    const stageDirName = SELECT_NAME_TO_STAGE[stage.toLowerCase()] || "found";
    const slug = SlugMap.slugify(title);
    ctx.slugs.set(slug, page.id);

    const matches: string[] = [];
    if (title.toLowerCase().includes(lowerQuery)) matches.push(title);
    if (company.toLowerCase().includes(lowerQuery)) matches.push(company);

    if (matches.length > 0) {
      results.push({ path: `jobs/${stageDirName}/${slug}`, matches });
    }
  }

  return results;
}

async function searchChildPages(
  ctx: NotionContext,
  query: string,
  scope: string,
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const lowerQuery = query.toLowerCase();
  const parsed = scope ? parsePath(scope) : null;

  // Get all jobs to search their child pages
  const stagesToSearch = parsed?.stage ? [parsed.stage] : [...PIPELINE_STAGES];

  for (const stage of stagesToSearch) {
    const items = await listIssuesInStage(ctx, stage);
    for (const item of items) {
      const jobPageId = ctx.slugs.getId(item.name);
      if (!jobPageId) continue;

      const blocks = await getAllBlocks(ctx.client, jobPageId);
      for (const block of blocks) {
        if (block.type !== "child_page") continue;
        const childTitle = block.child_page?.title || "";

        // Read child page content
        try {
          const childBlocks = await getAllBlocks(ctx.client, block.id);
          const content = blocksToMarkdown(childBlocks);
          const snippet = extractSnippet(content, query, lowerQuery);
          if (snippet === null) continue;

          let childPath: string;
          if (childTitle.startsWith(DOC_PREFIX)) {
            const docName = childTitle.slice(DOC_PREFIX.length);
            childPath = `${item.path}/docs/${docName}`;
          } else {
            childPath = `${item.path}/${childTitle}`;
          }

          results.push({ path: childPath, matches: [snippet] });
        } catch {
          // Skip unreadable child pages
        }
      }
    }
  }

  return results;
}

async function searchProfileDocs(ctx: NotionContext, query: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const lowerQuery = query.toLowerCase();
  const docs = await listProfileDocuments(ctx);

  for (const doc of docs) {
    const childId = await findChildPage(ctx.client, ctx.profilePageId, doc.name);
    if (!childId) continue;

    try {
      const blocks = await getAllBlocks(ctx.client, childId);
      const content = blocksToMarkdown(blocks);
      const snippet = extractSnippet(content, query, lowerQuery);
      if (snippet === null) continue;

      results.push({ path: doc.path, matches: [snippet] });
    } catch {
      // Skip unreadable docs
    }
  }

  return results;
}

async function statJob(ctx: NotionContext, path: string): Promise<StatResult> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const pageId = await findJobPageId(ctx, slug);
  if (!pageId) throw new Error(`Job not found: ${slug}`);

  const page = await ctx.client.pages.retrieve({ page_id: pageId }) as any;

  const stage = page.properties?.[PROP.STAGE]?.select?.name;
  const reason = page.properties?.[PROP.REASON]?.rich_text
    ?.map((t: any) => t.plain_text)
    .join("") || undefined;
  const tags = page.properties?.[PROP.TAGS]?.multi_select
    ?.map((t: any) => t.name) || undefined;

  return {
    path,
    type: "notion:database-row",
    createdAt: page.created_time,
    updatedAt: page.last_edited_time,
    status: stage,
    reason: reason || undefined,
    tags: tags?.length ? tags : undefined,
  };
}

async function buildFullTree(ctx: NotionContext): Promise<TreeNode> {
  const [jobsTree, profileTree] = await Promise.all([
    buildJobsTree(ctx),
    buildProfileTree(ctx),
  ]);

  return {
    name: "trak://",
    path: "",
    type: "root",
    children: [profileTree, jobsTree],
  };
}

async function buildJobsTree(ctx: NotionContext): Promise<TreeNode> {
  const children: TreeNode[] = [];
  for (const stage of PIPELINE_STAGES) {
    children.push(await buildStageTree(ctx, stage));
  }
  return { name: "jobs", path: "jobs", type: "directory", children };
}

async function buildStageTree(ctx: NotionContext, stage: string): Promise<TreeNode> {
  const items = await listIssuesInStage(ctx, stage);
  const children: TreeNode[] = items.map((item) => ({
    name: item.name,
    path: item.path,
    type: "notion:database-row",
  }));
  return { name: stage, path: `jobs/${stage}`, type: "notion:stage", children };
}

async function buildJobTree(
  ctx: NotionContext,
  stage: string,
  slug: string,
): Promise<TreeNode> {
  const basePath = `jobs/${stage}/${slug}`;
  const { comments, docs } = await listSubDocuments(ctx, slug, basePath);

  const children: TreeNode[] = comments.map((d) => ({
    name: d.name,
    path: d.path,
    type: d.type,
  }));

  if (docs.length > 0) {
    children.push({
      name: "docs",
      path: `${basePath}/docs`,
      type: "notion:doc-list",
      children: docs.map((d) => ({
        name: d.name,
        path: d.path,
        type: d.type,
      })),
    });
  }

  return { name: slug, path: basePath, type: "notion:database-row", children };
}

async function buildProfileTree(ctx: NotionContext): Promise<TreeNode> {
  const docs = await listProfileDocuments(ctx);
  const children: TreeNode[] = docs.map((doc) => ({
    name: doc.name,
    path: doc.path,
    type: "notion:page",
  }));
  return { name: "profile", path: "profile", type: "directory", children };
}

// ── Move (tasks 6.1-6.2) ──

async function moveJob(
  ctx: NotionContext,
  from: string,
  to: string,
  metadata: MoveMetadata,
): Promise<void> {
  const fromParsed = parsePath(from);
  const toParsed = parsePath(to);

  if (!fromParsed.identifier) throw new Error(`Invalid source path: ${from}`);
  if (!toParsed.stage) throw new Error(`Invalid destination path: ${to}`);

  const targetStageName = STAGE_TO_SELECT_NAME[toParsed.stage];
  if (!targetStageName) throw new Error(`Unknown target stage: ${toParsed.stage}`);

  const pageId = await findJobPageId(ctx, fromParsed.identifier);
  if (!pageId) throw new Error(`Job not found: ${fromParsed.identifier}`);

  const properties: Record<string, any> = {
    [PROP.STAGE]: { select: { name: targetStageName } },
  };

  // Set reason when moving to did-not-fit
  if (metadata.reason) {
    properties[PROP.REASON] = {
      rich_text: [{ text: { content: metadata.reason } }],
    };
  }

  await ctx.client.pages.update({ page_id: pageId, properties });
}

// ── Helpers ──

function listPipelineStages(): ListItem[] {
  return PIPELINE_STAGES.map((stage) => ({
    name: stage,
    path: `jobs/${stage}`,
    type: "notion:stage",
  }));
}

// ── Snapshot (cache warming) ──

/**
 * Build a flat searchable record list covering everything `tree(path)` exposes.
 * Single pass per scope — same block-walking the live `search()` does, but only once.
 */
async function snapshotAllJobs(ctx: NotionContext): Promise<CacheSnapshot> {
  const records: CacheRecord[] = [];
  for (const stage of PIPELINE_STAGES) {
    records.push(...(await snapshotStage(ctx, stage)));
  }
  return records;
}

async function snapshotStage(ctx: NotionContext, stage: string): Promise<CacheSnapshot> {
  const stageName = STAGE_TO_SELECT_NAME[stage];
  if (!stageName) return [];

  const response = await ctx.client.databases.query({
    database_id: ctx.databaseId,
    filter: { property: PROP.STAGE, select: { equals: stageName } },
  });

  const records: CacheRecord[] = [];
  const seen = new Set<string>();

  for (const page of response.results) {
    const p = page as any;
    const title = p.properties?.[PROP.TITLE]?.title?.map((t: any) => t.plain_text).join("") || "";
    const slug = SlugMap.slugify(title);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    ctx.slugs.set(slug, page.id);
    records.push(...(await snapshotJobByPageId(ctx, stage, slug, page.id, title, p.properties)));
  }

  return records;
}

async function snapshotJob(
  ctx: NotionContext,
  stage: string,
  slug: string,
): Promise<CacheSnapshot> {
  const pageId = await findJobPageId(ctx, slug);
  if (!pageId) return [];
  const page = (await ctx.client.pages.retrieve({ page_id: pageId })) as any;
  const title = page.properties?.[PROP.TITLE]?.title?.map((t: any) => t.plain_text).join("") || slug;
  return snapshotJobByPageId(ctx, stage, slug, pageId, title, page.properties);
}

async function snapshotJobByPageId(
  ctx: NotionContext,
  stage: string,
  slug: string,
  pageId: string,
  title: string,
  properties: any,
): Promise<CacheSnapshot> {
  const basePath = `jobs/${stage}/${slug}`;
  const records: CacheRecord[] = [];

  const company = properties?.[PROP.COMPANY]?.rich_text?.map((t: any) => t.plain_text).join("") || "";
  const url = properties?.[PROP.URL]?.url || "";
  const location = properties?.[PROP.LOCATION]?.rich_text?.map((t: any) => t.plain_text).join("") || "";
  const tags = properties?.[PROP.TAGS]?.multi_select?.map((t: any) => t.name) || [];

  const jobBlocks = await getAllBlocks(ctx.client, pageId);
  const jobBody = blocksToMarkdown(jobBlocks);

  records.push({
    path: basePath,
    type: "notion:database-row",
    title,
    body: jobBody || undefined,
    fields: compactFields({ company, url, location, tags: tags.length ? tags : undefined }),
  });

  for (const block of jobBlocks) {
    if (block.type !== "child_page") continue;
    const childTitle = block.child_page?.title || "";
    let childPath: string;
    let isDoc = false;
    if (childTitle.startsWith(DOC_PREFIX)) {
      const docName = childTitle.slice(DOC_PREFIX.length);
      childPath = `${basePath}/docs/${docName}`;
      isDoc = true;
    } else {
      childPath = `${basePath}/${childTitle}`;
    }

    let body: string | undefined;
    try {
      const childBlocks = await getAllBlocks(ctx.client, block.id);
      body = blocksToMarkdown(childBlocks) || undefined;
    } catch {
      // Skip unreadable child page bodies — record the path with no body
      body = undefined;
    }

    records.push({
      path: childPath,
      type: "notion:child-page",
      title: isDoc ? childTitle.slice(DOC_PREFIX.length) : childTitle,
      body,
    });
  }

  return records;
}

async function snapshotProfile(ctx: NotionContext): Promise<CacheSnapshot> {
  const records: CacheRecord[] = [];
  const profileBlocks = await getAllBlocks(ctx.client, ctx.profilePageId);

  for (const block of profileBlocks) {
    if (block.type !== "child_page") continue;
    const docTitle = block.child_page?.title || "";
    let body: string | undefined;
    try {
      const docBlocks = await getAllBlocks(ctx.client, block.id);
      body = blocksToMarkdown(docBlocks) || undefined;
    } catch {
      body = undefined;
    }
    records.push({
      path: `profile/${docTitle}`,
      type: "notion:page",
      title: docTitle,
      body,
    });
  }

  return records;
}

function compactFields(fields: Record<string, unknown>): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === "") continue;
    out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

async function findJobPageId(ctx: NotionContext, slug: string): Promise<string | null> {
  // Fast path: slug map
  const cachedId = ctx.slugs.getId(slug);
  if (cachedId) {
    try {
      const page = await ctx.client.pages.retrieve({ page_id: cachedId }) as any;
      if (!page.archived) return cachedId;
    } catch {
      ctx.slugs.remove(slug);
    }
  }

  // Slow path: query database and match by title slug
  let cursor: string | undefined;
  do {
    const response = await ctx.client.databases.query({
      database_id: ctx.databaseId,
      start_cursor: cursor,
      page_size: 100,
    });

    for (const page of response.results) {
      const p = page as any;
      if (p.archived) continue;
      const title = p.properties?.[PROP.TITLE]?.title?.map((t: any) => t.plain_text).join("") || "";
      const pageSlug = SlugMap.slugify(title);
      ctx.slugs.set(pageSlug, page.id);
      if (pageSlug === slug) return page.id;
    }

    cursor = response.has_more ? response.next_cursor ?? undefined : undefined;
  } while (cursor);

  return null;
}
