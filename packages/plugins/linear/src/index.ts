import type {
  TrakBackend,
  WriteOpts,
  MoveMetadata,
  StatResult,
  SearchResult,
  TreeNode,
  ListItem,
} from "@trak/core";
import { type LinearContext, initClient, scaffoldStates, fetchAllIssues } from "./client.js";
import { SlugMap } from "./slug-map.js";
import { parsePath, makeTag, extractTagName, MOVE_REASON_TAG, PIPELINE_STAGES, PROFILE_DOCUMENTS, TRAK_DOC_PREFIX } from "./constants.js";
import { writeIssue, readIssue, deleteIssue, statIssue, searchIssues, syncLabels, findIssueByIdentifier } from "./issues.js";
import { writeComment, readComment, deleteComment, listSubDocuments } from "./comments.js";
import { writeDocument, readDocument, deleteDocument, listDocuments, scaffoldDocuments, writeIssueDocument, readIssueDocument, deleteIssueDocument, listIssueDocuments } from "./documents.js";

export { defaultMappings } from "./mappings.js";

export class LinearBackend implements TrakBackend {
  private ctx!: LinearContext;

  async authenticate(credentials: Record<string, string>): Promise<void> {
    this.ctx = await initClient(credentials);
    // Flush slug map to disk on process exit
    process.on("exit", () => this.ctx.slugs.flush());
  }

  async scaffold(): Promise<void> {
    await scaffoldStates(this.ctx);
    await scaffoldDocuments(this.ctx, PROFILE_DOCUMENTS);
  }

  async write(path: string, type: string, data: unknown, opts: WriteOpts): Promise<void> {
    const parsed = parsePath(path);

    if (type === "linear:document") {
      await writeDocument(this.ctx, path, data);
      return;
    }

    if (type === "linear:issue-doc") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid issue document path: ${path}`);
      }
      const docsPath = `jobs/${parsed.stage}/${parsed.identifier}/docs/${parsed.subDoc}`;
      await writeIssueDocument(this.ctx, parsed.identifier, parsed.subDoc, docsPath, data);
      return;
    }

    if (type === "linear:comment") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid comment path: ${path}`);
      }
      await writeComment(this.ctx, path, parsed.identifier, parsed.subDoc, data, opts);
      return;
    }

    if (type === "linear:issue") {
      const issueIdentifier = await writeIssue(this.ctx, path, data, opts);

      // Add company as a label
      if (data && typeof data === "object" && issueIdentifier) {
        const record = data as Record<string, unknown>;
        if (record.company && typeof record.company === "string") {
          const issue = await findIssueByIdentifier(this.ctx, issueIdentifier);
          if (issue) {
            await syncLabels(this.ctx, issue.id, [record.company], record.company);
          }
        }
      }
      return;
    }

    throw new Error(`Unsupported type for write: ${type}`);
  }

  async read(path: string, type: string): Promise<unknown> {
    const parsed = parsePath(path);

    // Directory listings
    if (parsed.root === "profile" && !parsed.subDoc) {
      return listDocuments(this.ctx, "profile/");
    }

    if (parsed.root === "jobs" && !parsed.stage) {
      // List pipeline stages
      return listPipelineStages();
    }

    if (parsed.root === "jobs" && parsed.stage && !parsed.identifier) {
      // List issues in a stage
      return listIssuesInStage(this.ctx, parsed.stage);
    }

    if (parsed.root === "jobs" && parsed.identifier && !parsed.subDoc && !parsed.isDoc) {
      return readIssue(this.ctx, path);
    }

    // Item reads
    if (type === "linear:document") {
      return readDocument(this.ctx, path);
    }

    if (type === "linear:issue-doc-list") {
      if (!parsed.identifier) {
        throw new Error(`Invalid docs path: ${path}`);
      }
      const docsBasePath = `jobs/${parsed.stage}/${parsed.identifier}/docs`;
      return listIssueDocuments(this.ctx, parsed.identifier, docsBasePath);
    }

    if (type === "linear:issue-doc") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid issue document path: ${path}`);
      }
      const docsPath = `jobs/${parsed.stage}/${parsed.identifier}/docs/${parsed.subDoc}`;
      return readIssueDocument(this.ctx, docsPath);
    }

    if (type === "linear:comment") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid comment path: ${path}`);
      }
      return readComment(this.ctx, parsed.identifier, parsed.subDoc);
    }

    if (type === "linear:issue") {
      return readIssue(this.ctx, path);
    }

    throw new Error(`Unsupported type for read: ${type}`);
  }

  async delete(path: string, type: string): Promise<void> {
    const parsed = parsePath(path);

    if (type === "linear:document") {
      await deleteDocument(this.ctx, path);
      return;
    }

    if (type === "linear:issue-doc") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid issue document path: ${path}`);
      }
      const docsPath = `jobs/${parsed.stage}/${parsed.identifier}/docs/${parsed.subDoc}`;
      await deleteIssueDocument(this.ctx, parsed.identifier, parsed.subDoc, docsPath);
      return;
    }

    if (type === "linear:comment") {
      if (!parsed.identifier || !parsed.subDoc) {
        throw new Error(`Invalid comment path: ${path}`);
      }
      await deleteComment(this.ctx, parsed.identifier, parsed.subDoc);
      return;
    }

    if (type === "linear:issue") {
      await deleteIssue(this.ctx, path);
      return;
    }

    throw new Error(`Unsupported type for delete: ${type}`);
  }

  async search(query: string, scope: string): Promise<SearchResult[]> {
    const results: SearchResult[] = [];
    const parsed = scope ? parsePath(scope) : null;

    // Search issues if scope is jobs or empty
    if (!parsed || parsed.root === "jobs") {
      const issueResults = await searchIssues(this.ctx, query, scope);
      results.push(...issueResults);

      // Also search comments on matching issues
      const commentResults = await searchComments(this.ctx, query, scope);
      results.push(...commentResults);

      // Also search issue documents
      const issueDocResults = await searchIssueDocuments(this.ctx, query);
      results.push(...issueDocResults);
    }

    // Search documents if scope is profile or empty
    if (!parsed || parsed.root === "profile") {
      const docResults = await searchDocuments(this.ctx, query);
      results.push(...docResults);
    }

    return results;
  }

  async move(from: string, to: string, type: string, metadata: MoveMetadata): Promise<void> {
    const fromParsed = parsePath(from);
    const toParsed = parsePath(to);

    if (!fromParsed.identifier) throw new Error(`Invalid source path: ${from}`);
    if (!toParsed.stage) throw new Error(`Invalid destination path: ${to}`);

    const targetStateId = this.ctx.stateMap.get(toParsed.stage);
    if (!targetStateId) {
      throw new Error(`Target stage does not exist: ${toParsed.stage}`);
    }

    const issue = await findIssueByIdentifier(this.ctx, fromParsed.identifier);
    if (!issue) throw new Error(`Issue not found: ${fromParsed.identifier}`);

    // Update workflow state
    await this.ctx.client.updateIssue(issue.id, { stateId: targetStateId });

    // Persist move reason if provided
    if (metadata.reason) {
      const fromState = fromParsed.stage || "unknown";
      const toState = toParsed.stage;
      const timestamp = new Date().toISOString();
      const reasonLine = `${timestamp} | ${fromState} → ${toState}: ${metadata.reason}`;

      const tag = makeTag(MOVE_REASON_TAG);

      // Find existing move-reason comment to append to
      const comments = await issue.comments();
      let existingComment = null;
      for (const comment of comments.nodes) {
        const firstLine = comment.body.split("\n")[0].trim();
        if (firstLine === tag) {
          existingComment = comment;
          break;
        }
      }

      if (existingComment) {
        await this.ctx.client.updateComment(existingComment.id, {
          body: existingComment.body + "\n" + reasonLine,
        });
      } else {
        await this.ctx.client.createComment({
          issueId: issue.id,
          body: tag + "\n" + reasonLine,
        });
      }
    }
  }

  async stat(path: string, type: string): Promise<StatResult> {
    if (type === "linear:issue") {
      return statIssue(this.ctx, path);
    }
    throw new Error(`Unsupported type for stat: ${type}`);
  }

  async mkdir(path: string): Promise<void> {
    const parsed = parsePath(path);

    if (parsed.root === "profile") {
      // Profile is virtual, backed by documents — no-op
      return;
    }

    if (parsed.root === "jobs" && parsed.stage) {
      // Validate the stage exists as a workflow state
      if (!this.ctx.stateMap.has(parsed.stage)) {
        throw new Error(`Unknown pipeline stage: ${parsed.stage}`);
      }
      // No-op — workflow states are the source of truth
      return;
    }

    if (parsed.root === "jobs" && !parsed.stage) {
      // Top-level jobs directory — no-op
      return;
    }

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

    if (parsed.root === "jobs" && parsed.stage && parsed.identifier && parsed.isDoc) {
      // jobs/<stage>/<slug>/docs
      const docsBasePath = `jobs/${parsed.stage}/${parsed.identifier}/docs`;
      const issueDocs = await listIssueDocuments(this.ctx, parsed.identifier, docsBasePath);
      return {
        name: "docs",
        path: docsBasePath,
        type: "linear:issue-doc-list",
        children: issueDocs.map((d) => ({
          name: d.name,
          path: d.path,
          type: d.type,
        })),
      };
    }

    if (parsed.root === "jobs" && parsed.stage && parsed.identifier) {
      const basePath = `jobs/${parsed.stage}/${parsed.identifier}`;
      const [subDocs, issueDocs] = await Promise.all([
        listSubDocuments(this.ctx, parsed.identifier, basePath),
        listIssueDocuments(this.ctx, parsed.identifier, `${basePath}/docs`),
      ]);

      const children = subDocs.map((d) => ({
        name: d.name,
        path: d.path,
        type: d.type,
      }));

      // Add docs/ folder if there are any issue documents
      if (issueDocs.length > 0) {
        children.push({
          name: "docs",
          path: `${basePath}/docs`,
          type: "linear:issue-doc-list",
          children: issueDocs.map((d) => ({
            name: d.name,
            path: d.path,
            type: d.type,
          })),
        } as TreeNode);
      }

      return {
        name: parsed.identifier,
        path: basePath,
        type: "linear:issue",
        children,
      };
    }

    if (parsed.root === "jobs" && parsed.stage) {
      return buildStageTree(this.ctx, parsed.stage);
    }

    if (parsed.root === "jobs") {
      return buildJobsTree(this.ctx);
    }

    throw new Error(`Invalid tree path: ${path}`);
  }
}

// --- Navigation helpers ---

function listPipelineStages(): ListItem[] {
  return PIPELINE_STAGES.map((stage) => ({
    name: stage,
    path: `jobs/${stage}`,
    type: "linear:status",
  }));
}

async function listIssuesInStage(ctx: LinearContext, stage: string): Promise<ListItem[]> {
  const stateId = ctx.stateMap.get(stage);
  if (!stateId) return [];

  const issues = await fetchAllIssues(await ctx.client.issues({
    filter: {
      team: { id: { eq: ctx.teamId } },
      project: ctx.projectId ? { id: { eq: ctx.projectId } } : undefined,
      state: { id: { eq: stateId } },
    },
  }));

  const seen = new Set<string>();
  const items: ListItem[] = [];
  for (const issue of issues) {
    const slug = SlugMap.slugify(issue.title);
    ctx.slugs.set(slug, issue.id);
    // Skip duplicate slugs — first one wins (slug map already points to it)
    if (seen.has(slug)) continue;
    seen.add(slug);
    items.push({
      name: slug,
      path: `jobs/${stage}/${slug}`,
      type: "linear:issue",
    });
  }
  return items;
}

async function buildFullTree(ctx: LinearContext): Promise<TreeNode> {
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

async function buildJobsTree(ctx: LinearContext): Promise<TreeNode> {
  const children: TreeNode[] = [];

  for (const stage of PIPELINE_STAGES) {
    const stageTree = await buildStageTree(ctx, stage);
    children.push(stageTree);
  }

  return { name: "jobs", path: "jobs", type: "directory", children };
}

async function buildStageTree(ctx: LinearContext, stage: string): Promise<TreeNode> {
  const items = await listIssuesInStage(ctx, stage);

  const children: TreeNode[] = items.map((item) => ({
    name: item.name,
    path: item.path,
    type: "linear:issue",
  }));

  return { name: stage, path: `jobs/${stage}`, type: "linear:status", children };
}

async function buildProfileTree(ctx: LinearContext): Promise<TreeNode> {
  const docs = await listDocuments(ctx, "profile/");

  const children: TreeNode[] = docs.map((doc) => ({
    name: doc.name,
    path: doc.path,
    type: "linear:document",
  }));

  return { name: "profile", path: "profile", type: "directory", children };
}

async function searchComments(ctx: LinearContext, query: string, scope: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const parsed = scope ? parsePath(scope) : null;
  const stateId = parsed?.stage ? ctx.stateMap.get(parsed.stage) : undefined;

  const issues = await fetchAllIssues(await ctx.client.issues({
    filter: {
      team: { id: { eq: ctx.teamId } },
      project: ctx.projectId ? { id: { eq: ctx.projectId } } : undefined,
      state: stateId ? { id: { eq: stateId } } : undefined,
    },
  }));

  const lowerQuery = query.toLowerCase();

  for (const issue of issues) {
    const comments = await issue.comments();
    const state = await issue.state;
    const stageName = state ? state.name.toLowerCase().replace(/\s+/g, "-") : "found";
    const slug = SlugMap.slugify(issue.title);
    ctx.slugs.set(slug, issue.id);

    for (const comment of comments.nodes) {
      if (!comment.body.toLowerCase().includes(lowerQuery)) continue;
      const firstLine = comment.body.split("\n")[0];
      const tagName = extractTagName(firstLine);
      if (!tagName) continue;

      const idx = comment.body.toLowerCase().indexOf(lowerQuery);
      const start = Math.max(0, idx - 60);
      const end = Math.min(comment.body.length, idx + query.length + 60);
      const snippet = comment.body.slice(start, end);

      results.push({
        path: `jobs/${stageName}/${slug}/${tagName}`,
        matches: [snippet],
      });
    }
  }

  return results;
}

async function searchIssueDocuments(ctx: LinearContext, query: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const docs = await ctx.client.documents();
  const lowerQuery = query.toLowerCase();
  const jobsDocPrefix = TRAK_DOC_PREFIX + "jobs/";

  for (const doc of docs.nodes) {
    if (!doc.title.startsWith(jobsDocPrefix)) continue;
    if (!doc.title.includes("/docs/")) continue;
    const matches: string[] = [];

    if (doc.content?.toLowerCase().includes(lowerQuery)) {
      const idx = doc.content.toLowerCase().indexOf(lowerQuery);
      const start = Math.max(0, idx - 60);
      const end = Math.min(doc.content.length, idx + query.length + 60);
      matches.push(doc.content.slice(start, end));
    }

    if (matches.length > 0) {
      const path = doc.title.slice(TRAK_DOC_PREFIX.length);
      results.push({ path, matches });
    }
  }

  return results;
}

async function searchDocuments(ctx: LinearContext, query: string): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const docs = await ctx.client.documents();
  const lowerQuery = query.toLowerCase();

  for (const doc of docs.nodes) {
    if (!doc.title.startsWith(TRAK_DOC_PREFIX)) continue;
    const matches: string[] = [];

    if (doc.content?.toLowerCase().includes(lowerQuery)) {
      const idx = doc.content.toLowerCase().indexOf(lowerQuery);
      const start = Math.max(0, idx - 60);
      const end = Math.min(doc.content.length, idx + query.length + 60);
      matches.push(doc.content.slice(start, end));
    }

    if (matches.length > 0) {
      const path = doc.title.slice(TRAK_DOC_PREFIX.length);
      results.push({ path, matches });
    }
  }

  return results;
}
