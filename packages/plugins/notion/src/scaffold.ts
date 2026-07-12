import type { NotionContext } from "./client.js";
import { findChildPage } from "./client.js";
import { PIPELINE_STAGES, STAGE_TO_SELECT_NAME, STAGE_TO_COLOR, PROP } from "./constants.js";

/**
 * Create a Notion database with all required properties and a board view.
 * Returns the database ID.
 */
export async function createDatabase(
  ctx: NotionContext,
  parentPageId: string,
): Promise<string> {
  const stageOptions = PIPELINE_STAGES.map((stage) => ({
    name: STAGE_TO_SELECT_NAME[stage],
    color: STAGE_TO_COLOR[stage] as any,
  }));

  const response = await ctx.client.databases.create({
    parent: { type: "page_id", page_id: parentPageId },
    title: [{ type: "text", text: { content: "trak: Jobs" } }],
    properties: {
      [PROP.TITLE]: { title: {} },
      [PROP.COMPANY]: { rich_text: {} },
      [PROP.URL]: { url: {} },
      [PROP.LOCATION]: { rich_text: {} },
      [PROP.SALARY]: { rich_text: {} },
      [PROP.TAGS]: { multi_select: { options: [] } },
      [PROP.ADDED]: { date: {} },
      [PROP.REASON]: { rich_text: {} },
      [PROP.SOURCE]: { rich_text: {} },
      [PROP.STAGE]: {
        select: { options: stageOptions },
      },
    },
  });

  // Add board view grouped by Stage
  // Note: The Notion API creates a default table view. We can't directly create
  // a board view via the API as of the current SDK version. The database is
  // still fully functional — users can add a board view manually in the UI.

  return response.id;
}

/**
 * Create the "trak: Profile" parent page with resume and criteria child pages.
 * Returns the profile page ID.
 */
export async function createProfilePage(
  ctx: NotionContext,
  parentPageId: string,
): Promise<string> {
  // Create parent page
  const profilePage = await ctx.client.pages.create({
    parent: { type: "page_id", page_id: parentPageId },
    properties: {
      title: { title: [{ text: { content: "trak: Profile" } }] },
    },
    children: [],
  });

  const profilePageId = profilePage.id;

  // Create resume child page
  await ctx.client.pages.create({
    parent: { type: "page_id", page_id: profilePageId },
    properties: {
      title: { title: [{ text: { content: "resume" } }] },
    },
    children: [],
  });

  // Create criteria child page
  await ctx.client.pages.create({
    parent: { type: "page_id", page_id: profilePageId },
    properties: {
      title: { title: [{ text: { content: "criteria" } }] },
    },
    children: [],
  });

  return profilePageId;
}

/**
 * Full scaffold: create database + profile page under a workspace page.
 * Returns { databaseId, profilePageId }.
 */
export async function scaffold(
  ctx: NotionContext,
  workspacePageId: string,
): Promise<{ databaseId: string; profilePageId: string }> {
  const databaseId = await createDatabase(ctx, workspacePageId);
  const profilePageId = await createProfilePage(ctx, workspacePageId);
  return { databaseId, profilePageId };
}

/**
 * Ensure profile child pages exist (idempotent).
 * Creates any missing child pages under the profile parent.
 */
export async function ensureProfileDocuments(
  ctx: NotionContext,
  docNames: readonly string[],
): Promise<void> {
  for (const fullPath of docNames) {
    // fullPath is like "profile/resume" — extract the doc name
    const docName = fullPath.split("/").pop()!;
    const existing = await findChildPage(ctx.client, ctx.profilePageId, docName);
    if (!existing) {
      await ctx.client.pages.create({
        parent: { type: "page_id", page_id: ctx.profilePageId },
        properties: {
          title: { title: [{ text: { content: docName } }] },
        },
        children: [],
      });
    }
  }
}
