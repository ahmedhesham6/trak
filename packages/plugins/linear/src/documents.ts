import type { LinearContext } from "./client.js";
import type { ListItem } from "@trak/core";
import { TRAK_DOC_PREFIX } from "./constants.js";

export async function writeDocument(
  ctx: LinearContext,
  path: string,
  data: unknown,
): Promise<void> {
  const docTitle = TRAK_DOC_PREFIX + path;
  const content = typeof data === "string" ? data : JSON.stringify(data, null, 2);

  const existing = await findDocumentByTitle(ctx, docTitle);

  if (existing) {
    await ctx.client.updateDocument(existing.id, { content });
  } else {
    await ctx.client.createDocument({
      title: docTitle,
      content,
      ...(ctx.projectId
        ? { projectId: ctx.projectId }
        : { teamId: ctx.teamId }),
    } as Parameters<typeof ctx.client.createDocument>[0]);
  }
}

export async function readDocument(
  ctx: LinearContext,
  path: string,
): Promise<string> {
  const docTitle = TRAK_DOC_PREFIX + path;
  const doc = await findDocumentByTitle(ctx, docTitle);
  if (!doc) throw new Error(`Document not found: ${path}`);
  return doc.content || "";
}

export async function deleteDocument(
  ctx: LinearContext,
  path: string,
): Promise<void> {
  const docTitle = TRAK_DOC_PREFIX + path;
  const doc = await findDocumentByTitle(ctx, docTitle);
  if (!doc) throw new Error(`Document not found: ${path}`);
  await ctx.client.deleteDocument(doc.id);
}

export async function listDocuments(
  ctx: LinearContext,
  prefix: string,
): Promise<ListItem[]> {
  const fullPrefix = TRAK_DOC_PREFIX + prefix;
  const docs = await ctx.client.documents();
  const items: ListItem[] = [];

  for (const doc of docs.nodes) {
    if (doc.title.startsWith(fullPrefix)) {
      const relativePath = doc.title.slice(TRAK_DOC_PREFIX.length);
      const name = relativePath.split("/").pop() || relativePath;
      items.push({
        name,
        path: relativePath,
        type: "linear:document",
      });
    }
  }

  return items;
}

/**
 * Create profile documents if they don't already exist.
 * Returns the list of document paths that were created.
 */
export async function scaffoldDocuments(
  ctx: LinearContext,
  paths: readonly string[],
): Promise<string[]> {
  const docs = await ctx.client.documents();
  const existingTitles = new Set(docs.nodes.map((d) => d.title));
  const created: string[] = [];

  for (const path of paths) {
    const docTitle = TRAK_DOC_PREFIX + path;
    if (existingTitles.has(docTitle)) continue;

    await ctx.client.createDocument({
      title: docTitle,
      content: "",
      ...(ctx.projectId
        ? { projectId: ctx.projectId }
        : { teamId: ctx.teamId }),
    } as Parameters<typeof ctx.client.createDocument>[0]);
    created.push(path);
  }

  return created;
}

// --- Issue documents (docs/ sub-path) ---

const ISSUE_DOC_REF_TAG = "[trak:doc-ref:";

export async function writeIssueDocument(
  ctx: LinearContext,
  issueIdentifier: string,
  docName: string,
  fullPath: string,
  data: unknown,
): Promise<void> {
  const { findIssueByIdentifier } = await import("./issues.js");
  const issue = await findIssueByIdentifier(ctx, issueIdentifier);
  if (!issue) throw new Error(`Issue not found: ${issueIdentifier}`);

  const docTitle = TRAK_DOC_PREFIX + fullPath;
  const content = typeof data === "string" ? data : JSON.stringify(data, null, 2);

  const existing = await findDocumentByTitle(ctx, docTitle);

  if (existing) {
    await ctx.client.updateDocument(existing.id, { content });
  } else {
    const payload = await ctx.client.createDocument({
      title: docTitle,
      content,
      ...(ctx.projectId
        ? { projectId: ctx.projectId }
        : { teamId: ctx.teamId }),
    } as Parameters<typeof ctx.client.createDocument>[0]);

    // Add a reference comment on the issue linking to the document
    const doc = await payload.document;
    if (doc) {
      const refTag = `${ISSUE_DOC_REF_TAG}${docName}]`;
      const comments = await issue.comments();
      let hasRef = false;
      for (const comment of comments.nodes) {
        if (comment.body.startsWith(refTag)) {
          hasRef = true;
          break;
        }
      }
      if (!hasRef) {
        await ctx.client.createComment({
          issueId: issue.id,
          body: `${refTag}\n📄 [${docName}](${doc.url})`,
        });
      }
    }
  }
}

export async function readIssueDocument(
  ctx: LinearContext,
  fullPath: string,
): Promise<string> {
  const docTitle = TRAK_DOC_PREFIX + fullPath;
  const doc = await findDocumentByTitle(ctx, docTitle);
  if (!doc) throw new Error(`Issue document not found: ${fullPath}`);
  return doc.content || "";
}

export async function deleteIssueDocument(
  ctx: LinearContext,
  issueIdentifier: string,
  docName: string,
  fullPath: string,
): Promise<void> {
  const { findIssueByIdentifier } = await import("./issues.js");
  const issue = await findIssueByIdentifier(ctx, issueIdentifier);

  const docTitle = TRAK_DOC_PREFIX + fullPath;
  const doc = await findDocumentByTitle(ctx, docTitle);
  if (!doc) throw new Error(`Issue document not found: ${fullPath}`);
  await ctx.client.deleteDocument(doc.id);

  // Clean up the reference comment on the issue
  if (issue) {
    const refTag = `${ISSUE_DOC_REF_TAG}${docName}]`;
    const comments = await issue.comments();
    for (const comment of comments.nodes) {
      if (comment.body.startsWith(refTag)) {
        await ctx.client.deleteComment(comment.id);
        break;
      }
    }
  }
}

export async function listIssueDocuments(
  ctx: LinearContext,
  issueIdentifier: string,
  basePath: string,
): Promise<ListItem[]> {
  const prefix = TRAK_DOC_PREFIX + basePath + "/";
  const docs = await ctx.client.documents();
  const items: ListItem[] = [];

  for (const doc of docs.nodes) {
    if (doc.title.startsWith(prefix)) {
      const name = doc.title.slice(prefix.length);
      if (!name.includes("/")) {
        items.push({
          name,
          path: `${basePath}/${name}`,
          type: "linear:issue-doc",
        });
      }
    }
  }

  return items;
}

// --- Helpers ---

async function findDocumentByTitle(ctx: LinearContext, title: string) {
  const docs = await ctx.client.documents();
  for (const doc of docs.nodes) {
    if (doc.title === title) {
      return doc;
    }
  }
  return null;
}
