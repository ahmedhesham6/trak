import { Client } from "@notionhq/client";
import { SlugMap } from "./slug-map.js";

export interface NotionContext {
  client: Client;
  databaseId: string;
  profilePageId: string;
  slugs: SlugMap;
}

/**
 * Initialize the Notion client and context.
 * During init (before scaffold), databaseId and profilePageId may be empty.
 */
export async function initClient(credentials: Record<string, string>): Promise<NotionContext> {
  const { apiKey, databaseId, profilePageId } = credentials;

  if (!apiKey) {
    throw new Error("Notion authentication failed: apiKey is required");
  }

  const client = new Client({ auth: apiKey });

  // Validate the API key by fetching the bot user
  try {
    await client.users.me({});
  } catch {
    throw new Error("Notion authentication failed: invalid API key");
  }

  // Validate databaseId if provided
  if (databaseId) {
    try {
      await client.databases.retrieve({ database_id: databaseId });
    } catch {
      throw new Error(`Notion database not found: ${databaseId}`);
    }
  }

  // Validate profilePageId if provided
  if (profilePageId) {
    try {
      await client.pages.retrieve({ page_id: profilePageId });
    } catch {
      throw new Error(`Notion profile page not found: ${profilePageId}`);
    }
  }

  const slugs = new SlugMap();

  return {
    client,
    databaseId: databaseId || "",
    profilePageId: profilePageId || "",
    slugs,
  };
}

// ── Helper: paginate block children ──

export async function getAllBlocks(client: Client, blockId: string): Promise<any[]> {
  const blocks: any[] = [];
  let cursor: string | undefined;

  do {
    const response = await client.blocks.children.list({
      block_id: blockId,
      start_cursor: cursor,
      page_size: 100,
    });
    blocks.push(...response.results);
    cursor = response.has_more ? response.next_cursor ?? undefined : undefined;
  } while (cursor);

  return blocks;
}

// ── Helper: clear all blocks from a page ──

export async function clearPageBody(client: Client, pageId: string): Promise<void> {
  const blocks = await getAllBlocks(client, pageId);
  for (const block of blocks) {
    try {
      await client.blocks.delete({ block_id: block.id });
    } catch {
      // Block may already be deleted
    }
  }
}

// ── Helper: find child page by title under a parent ──

export async function findChildPage(
  client: Client,
  parentId: string,
  title: string,
): Promise<string | null> {
  const blocks = await getAllBlocks(client, parentId);
  for (const block of blocks) {
    if (block.type === "child_page" && block.child_page?.title === title) {
      return block.id;
    }
  }
  return null;
}
