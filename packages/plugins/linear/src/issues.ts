import { type LinearContext, fetchAllIssues } from "./client.js";
import type { StatResult, SearchResult, JobDetails } from "@trak/core";
import { parsePath, makeTag, MOVE_REASON_TAG, extractTagName } from "./constants.js";
import { serializeJobDetails, parseJobDetails } from "./serialization.js";
import { SlugMap } from "./slug-map.js";

export async function writeIssue(
  ctx: LinearContext,
  path: string,
  data: unknown,
  opts: { append?: boolean },
): Promise<string | undefined> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const payload = (typeof data === "string" ? { title: slug, description: data } : data) as JobDetails;
  // Combine company + title for the Linear issue title (e.g., "Stripe — Senior Backend Engineer")
  const rawTitle = payload.title || slug;
  const title = payload.company ? `${payload.company} — ${rawTitle}` : rawTitle;
  const body = serializeJobDetails(payload);

  const existing = await findIssueBySlug(ctx, slug);

  if (existing) {
    if (opts.append) {
      const current = existing.description || "";
      await ctx.client.updateIssue(existing.id, {
        description: current + "\n" + body,
      });
    } else {
      await ctx.client.updateIssue(existing.id, { title, description: body });
    }
    // Update slug map in case title changed
    const newSlug = SlugMap.slugify(title);
    if (newSlug !== slug) {
      ctx.slugs.remove(slug);
      ctx.slugs.set(newSlug, existing.id);
    }
    return newSlug;
  } else {
    // Resolve workflow state for the stage
    const stateId = parsed.stage ? ctx.stateMap.get(parsed.stage) : undefined;

    const result = await ctx.client.createIssue({
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      title,
      description: body,
      stateId,
    });
    const created = await result.issue;
    if (created) {
      const newSlug = SlugMap.slugify(created.title);
      ctx.slugs.set(newSlug, created.id);
      return newSlug;
    }
    return undefined;
  }
}

export async function readIssue(
  ctx: LinearContext,
  path: string,
): Promise<unknown> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const issue = await findIssueBySlug(ctx, slug);
  if (!issue) throw new Error(`Issue not found: ${slug}`);

  const details = parseJobDetails(issue.title, issue.description || "");

  // Include labels as tags
  const labels = await issue.labels();
  if (labels.nodes.length > 0) {
    details.tags = labels.nodes.map((l) => l.name);
  }

  return details;
}

export async function deleteIssue(
  ctx: LinearContext,
  path: string,
): Promise<void> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const issue = await findIssueBySlug(ctx, slug);
  if (!issue) throw new Error(`Issue not found: ${slug}`);

  await ctx.client.archiveIssue(issue.id);
  ctx.slugs.remove(slug);
}

export async function statIssue(
  ctx: LinearContext,
  path: string,
): Promise<StatResult> {
  const parsed = parsePath(path);
  const slug = parsed.identifier;
  if (!slug) throw new Error(`Invalid issue path: ${path}`);

  const issue = await findIssueBySlug(ctx, slug);
  if (!issue) throw new Error(`Issue not found: ${slug}`);

  const state = await issue.state;

  // Look for latest move-reason comment
  let reason: string | undefined;
  const comments = await issue.comments();
  for (const comment of comments.nodes) {
    const firstLine = comment.body.split("\n")[0];
    if (extractTagName(firstLine) === MOVE_REASON_TAG) {
      const lines = comment.body.split("\n").slice(1);
      const lastLine = lines[lines.length - 1];
      if (lastLine) {
        const reasonMatch = lastLine.match(/:\s*(.+)$/);
        reason = reasonMatch ? reasonMatch[1].trim() : lastLine.trim();
      }
    }
  }

  // Include labels as tags
  const labels = await issue.labels();
  const tags = labels.nodes.length > 0 ? labels.nodes.map((l) => l.name) : undefined;

  return {
    path,
    type: "linear:issue",
    createdAt: issue.createdAt.toISOString(),
    updatedAt: issue.updatedAt.toISOString(),
    status: state?.name,
    reason,
    tags,
  };
}

export async function searchIssues(
  ctx: LinearContext,
  query: string,
  scope: string,
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const parsed = scope ? parsePath(scope) : null;

  // Filter by workflow state if scoped to a stage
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
    const matches: string[] = [];
    const titleMatch = issue.title.toLowerCase().includes(lowerQuery);
    const bodyMatch = issue.description?.toLowerCase().includes(lowerQuery);

    if (titleMatch) matches.push(issue.title);
    if (bodyMatch) {
      const snippet = extractSnippet(issue.description!, query);
      if (snippet) matches.push(snippet);
    }

    if (matches.length > 0) {
      const state = await issue.state;
      const stageName = state ? state.name.toLowerCase().replace(/\s+/g, "-") : "found";
      const slug = SlugMap.slugify(issue.title);
      ctx.slugs.set(slug, issue.id);
      results.push({ path: `jobs/${stageName}/${slug}`, matches });
    }
  }

  return results;
}

const COMPANY_LABEL_COLOR = "#5e6ad2"; // indigo — stands out from default grey tags

export async function syncLabels(
  ctx: LinearContext,
  issueId: string,
  tags: string[],
  company?: string,
): Promise<void> {
  if (!tags.length) return;

  // Get existing labels for the team
  const team = await ctx.client.team(ctx.teamId);
  const labelsConn = await team.labels();
  const existingLabels = new Map(labelsConn.nodes.map((l) => [l.name.toLowerCase(), l.id]));

  const labelIds: string[] = [];

  for (const tag of tags) {
    const lower = tag.toLowerCase();
    let labelId = existingLabels.get(lower);

    if (!labelId) {
      const isCompany = company && lower === company.toLowerCase();
      try {
        const result = await ctx.client.createIssueLabel({
          teamId: ctx.teamId,
          name: tag,
          ...(isCompany ? { color: COMPANY_LABEL_COLOR } : {}),
        });
        const label = await result.issueLabel;
        if (label) {
          labelId = label.id;
        }
      } catch {
        console.warn(`[trak:linear] Could not create label: ${tag}`);
        continue;
      }
    }

    if (labelId) labelIds.push(labelId);
  }

  if (labelIds.length > 0) {
    await ctx.client.updateIssue(issueId, { labelIds });
  }
}

// --- Helpers ---

/**
 * Find an issue by slug. First checks the local slug map for a direct ID lookup,
 * then falls back to fetching all issues and matching by title-derived slug.
 */
export async function findIssueBySlug(ctx: LinearContext, slug: string) {
  // Fast path: slug map has a cached ID
  const cachedId = ctx.slugs.getId(slug);
  if (cachedId) {
    try {
      const issue = await ctx.client.issue(cachedId);
      if (issue) return issue;
    } catch {
      // ID might be stale, fall through to scan
      ctx.slugs.remove(slug);
    }
  }

  // Slow path: scan all issues and match by title slug
  const issues = await fetchAllIssues(await ctx.client.issues({
    filter: {
      team: { id: { eq: ctx.teamId } },
      project: ctx.projectId ? { id: { eq: ctx.projectId } } : undefined,
    },
  }));

  for (const issue of issues) {
    const issueSlug = SlugMap.slugify(issue.title);
    ctx.slugs.set(issueSlug, issue.id);
    if (issueSlug === slug) {
      return issue;
    }
  }
  return null;
}

/** Keep findIssueByIdentifier as an alias for backward compat in index.ts move logic */
export const findIssueByIdentifier = findIssueBySlug;

function extractSnippet(text: string, query: string, contextLen = 60): string | null {
  const lower = text.toLowerCase();
  const idx = lower.indexOf(query.toLowerCase());
  if (idx === -1) return null;
  const start = Math.max(0, idx - contextLen);
  const end = Math.min(text.length, idx + query.length + contextLen);
  return (start > 0 ? "..." : "") + text.slice(start, end) + (end < text.length ? "..." : "");
}
