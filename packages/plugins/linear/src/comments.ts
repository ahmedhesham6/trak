import type { LinearContext } from "./client.js";
import type { ListItem } from "@trak/core";
import { makeTag, extractTagName, TRAK_TAG_PREFIX } from "./constants.js";
import { findIssueByIdentifier } from "./issues.js";

export async function writeComment(
  ctx: LinearContext,
  path: string,
  issueIdentifier: string,
  subDocName: string,
  data: unknown,
  opts: { append?: boolean },
): Promise<void> {
  const issue = await findIssueByIdentifier(ctx, issueIdentifier);
  if (!issue) throw new Error(`Issue not found: ${issueIdentifier}`);

  const content = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  const tag = makeTag(subDocName);

  // Find existing tagged comment
  const existing = await findTaggedComment(ctx, issue.id, subDocName);

  if (existing) {
    if (opts.append) {
      await ctx.client.updateComment(existing.id, {
        body: existing.body + "\n" + content,
      });
    } else {
      await ctx.client.updateComment(existing.id, {
        body: tag + "\n" + content,
      });
    }
  } else {
    await ctx.client.createComment({
      issueId: issue.id,
      body: tag + "\n" + content,
    });
  }
}

export async function readComment(
  ctx: LinearContext,
  issueIdentifier: string,
  subDocName: string,
): Promise<string> {
  const issue = await findIssueByIdentifier(ctx, issueIdentifier);
  if (!issue) throw new Error(`Issue not found: ${issueIdentifier}`);

  const comment = await findTaggedComment(ctx, issue.id, subDocName);
  if (!comment) throw new Error(`Sub-document not found: ${subDocName}`);

  // Return content without the tag line
  const lines = comment.body.split("\n");
  return lines.slice(1).join("\n");
}

export async function deleteComment(
  ctx: LinearContext,
  issueIdentifier: string,
  subDocName: string,
): Promise<void> {
  const issue = await findIssueByIdentifier(ctx, issueIdentifier);
  if (!issue) throw new Error(`Issue not found: ${issueIdentifier}`);

  const comment = await findTaggedComment(ctx, issue.id, subDocName);
  if (!comment) throw new Error(`Sub-document not found: ${subDocName}`);

  await ctx.client.deleteComment(comment.id);
}

export async function listSubDocuments(
  ctx: LinearContext,
  issueIdentifier: string,
  basePath: string,
): Promise<ListItem[]> {
  const issue = await findIssueByIdentifier(ctx, issueIdentifier);
  if (!issue) throw new Error(`Issue not found: ${issueIdentifier}`);

  const items: ListItem[] = [];

  // Always include "details" as a virtual sub-document (it's the issue body)
  items.push({
    name: "details",
    path: `${basePath}/details`,
    type: "linear:issue",
  });

  const comments = await issue.comments();
  for (const comment of comments.nodes) {
    const firstLine = comment.body.split("\n")[0];
    const tagName = extractTagName(firstLine);
    if (tagName && tagName.startsWith("") && !tagName.startsWith("move-")) {
      // Skip internal tags like move-reason
      items.push({
        name: tagName,
        path: `${basePath}/${tagName}`,
        type: "linear:comment",
      });
    }
  }

  return items;
}

// --- Helpers ---

async function findTaggedComment(ctx: LinearContext, issueId: string, subDocName: string) {
  const issue = await ctx.client.issue(issueId);
  const comments = await issue.comments();
  const tag = makeTag(subDocName);

  for (const comment of comments.nodes) {
    const firstLine = comment.body.split("\n")[0].trim();
    if (firstLine === tag) {
      return comment;
    }
  }
  return null;
}
