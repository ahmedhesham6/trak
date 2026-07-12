import { describe, it, expect, mock, beforeEach } from "bun:test";
import { NotionBackend } from "./index";

// Mock the @notionhq/client
const mockPages: Map<string, any> = new Map();
const mockBlocks: Map<string, any[]> = new Map();
let mockDatabaseRows: any[] = [];

const mockClient = {
  users: {
    me: mock(async () => ({ id: "user-1", name: "Test User" })),
  },
  databases: {
    retrieve: mock(async ({ database_id }: any) => ({
      id: database_id,
      properties: {},
    })),
    query: mock(async ({ database_id, filter }: any) => {
      let results = mockDatabaseRows;
      if (filter?.property === "Stage" && filter?.select?.equals) {
        results = results.filter((r: any) =>
          r.properties?.Stage?.select?.name === filter.select.equals
        );
      }
      return { results, has_more: false, next_cursor: null };
    }),
    create: mock(async (params: any) => ({
      id: "db-new",
      ...params,
    })),
  },
  pages: {
    retrieve: mock(async ({ page_id }: any) => {
      const page = mockPages.get(page_id);
      if (!page) throw new Error(`Page not found: ${page_id}`);
      return page;
    }),
    create: mock(async (params: any) => {
      const id = `page-${Math.random().toString(36).slice(2, 8)}`;
      const page = { id, ...params, archived: false, created_time: "2026-04-01T00:00:00Z", last_edited_time: "2026-04-01T00:00:00Z" };
      mockPages.set(id, page);
      return page;
    }),
    update: mock(async ({ page_id, ...rest }: any) => {
      const page = mockPages.get(page_id) || { id: page_id };
      Object.assign(page, rest);
      mockPages.set(page_id, page);
      return page;
    }),
  },
  blocks: {
    children: {
      list: mock(async ({ block_id }: any) => ({
        results: mockBlocks.get(block_id) || [],
        has_more: false,
        next_cursor: null,
      })),
      append: mock(async ({ block_id, children }: any) => {
        const existing = mockBlocks.get(block_id) || [];
        mockBlocks.set(block_id, [...existing, ...children]);
        return { results: children };
      }),
    },
    delete: mock(async () => {}),
  },
};

// Override initClient to use our mock
mock.module("./client", () => ({
  initClient: async (credentials: Record<string, string>) => ({
    client: mockClient,
    databaseId: credentials.databaseId || "test-db",
    profilePageId: credentials.profilePageId || "test-profile",
    slugs: new (require("./slug-map").SlugMap)(),
  }),
  getAllBlocks: async (_client: any, blockId: string) => {
    return mockBlocks.get(blockId) || [];
  },
  clearPageBody: async (_client: any, pageId: string) => {
    mockBlocks.set(pageId, []);
  },
  findChildPage: async (_client: any, parentId: string, title: string) => {
    const blocks = mockBlocks.get(parentId) || [];
    for (const block of blocks) {
      if (block.type === "child_page" && block.child_page?.title === title) {
        return block.id;
      }
    }
    return null;
  },
}));

describe("NotionBackend", () => {
  let backend: NotionBackend;

  beforeEach(() => {
    mockPages.clear();
    mockBlocks.clear();
    mockDatabaseRows = [];
    backend = new NotionBackend();
  });

  it("exports defaultMappings", async () => {
    const { defaultMappings } = await import("./mappings");
    expect(defaultMappings["profile/*"]).toBe("notion:page");
    expect(defaultMappings["jobs/*/*"]).toBe("notion:database-row");
    expect(defaultMappings["jobs/*/*/docs/*"]).toBe("notion:child-page");
    expect(defaultMappings["jobs/*/*/*"]).toBe("notion:child-page");
  });

  it("has all TrakBackend methods", () => {
    expect(typeof backend.authenticate).toBe("function");
    expect(typeof backend.write).toBe("function");
    expect(typeof backend.read).toBe("function");
    expect(typeof backend.delete).toBe("function");
    expect(typeof backend.search).toBe("function");
    expect(typeof backend.move).toBe("function");
    expect(typeof backend.stat).toBe("function");
    expect(typeof backend.mkdir).toBe("function");
    expect(typeof backend.tree).toBe("function");
    expect(typeof backend.scaffold).toBe("function");
    expect(typeof backend.snapshot).toBe("function");
  });
});

describe("NotionBackend.snapshot", () => {
  let backend: NotionBackend;

  function jobRow(id: string, title: string, stage: string, extra: Record<string, unknown> = {}) {
    return {
      id,
      properties: {
        Title: { title: [{ plain_text: title }] },
        Stage: { select: { name: stage } },
        Company: { rich_text: extra.company ? [{ plain_text: extra.company }] : [] },
        URL: { url: extra.url ?? null },
        Location: { rich_text: extra.location ? [{ plain_text: extra.location }] : [] },
        Tags: { multi_select: (extra.tags as string[] | undefined)?.map((t) => ({ name: t })) ?? [] },
      },
      archived: false,
    };
  }

  function paragraph(text: string) {
    return {
      type: "paragraph",
      paragraph: { rich_text: [{ type: "text", plain_text: text, text: { content: text } }] },
    };
  }

  function childPage(id: string, title: string) {
    return { id, type: "child_page", child_page: { title } };
  }

  beforeEach(async () => {
    mockPages.clear();
    mockBlocks.clear();
    mockDatabaseRows = [];
    backend = new NotionBackend();
    await backend.authenticate({ databaseId: "test-db", profilePageId: "test-profile" });
  });

  it("snapshot at root returns jobs across stages plus profile", async () => {
    mockDatabaseRows = [
      jobRow("p-stripe", "Stripe — SBE", "Found", { company: "Stripe" }),
      jobRow("p-acme", "Acme — Eng", "Applied", { company: "Acme" }),
    ];
    mockBlocks.set("p-stripe", [paragraph("about payments")]);
    mockBlocks.set("p-acme", [paragraph("about widgets")]);
    mockBlocks.set("test-profile", [childPage("doc-resume", "resume")]);
    mockBlocks.set("doc-resume", [paragraph("Senior engineer with 10 years")]);

    const records = await backend.snapshot!();
    const paths = records.map((r) => r.path).sort();

    expect(paths).toContain("jobs/found/stripe-sbe");
    expect(paths).toContain("jobs/applied/acme-eng");
    expect(paths).toContain("profile/resume");
  });

  it("snapshot scoped to a stage only includes that stage's jobs", async () => {
    mockDatabaseRows = [
      jobRow("p-stripe", "Stripe — SBE", "Found", { company: "Stripe" }),
      jobRow("p-acme", "Acme — Eng", "Applied", { company: "Acme" }),
    ];
    mockBlocks.set("p-stripe", []);
    mockBlocks.set("p-acme", []);

    const records = await backend.snapshot!("jobs/found");
    const paths = records.map((r) => r.path);

    expect(paths).toContain("jobs/found/stripe-sbe");
    expect(paths).not.toContain("jobs/applied/acme-eng");
    expect(paths.every((p) => p.startsWith("jobs/found"))).toBe(true);
  });

  it("snapshot scoped to a single job includes its child pages", async () => {
    const row = jobRow("p-stripe", "Stripe — SBE", "Found", { company: "Stripe" });
    mockDatabaseRows = [row];
    mockPages.set("p-stripe", row);
    mockBlocks.set("p-stripe", [
      paragraph("Job description"),
      childPage("c-notes", "notes"),
      childPage("c-doc", "doc:cover-letter"),
    ]);
    mockBlocks.set("c-notes", [paragraph("called recruiter")]);
    mockBlocks.set("c-doc", [paragraph("Dear hiring manager")]);

    const records = await backend.snapshot!("jobs/found/stripe-sbe");

    const job = records.find((r) => r.path === "jobs/found/stripe-sbe");
    expect(job).toBeDefined();
    expect(job?.body).toContain("Job description");
    expect(job?.fields?.company).toBe("Stripe");

    const notes = records.find((r) => r.path === "jobs/found/stripe-sbe/notes");
    expect(notes?.body).toContain("called recruiter");

    const doc = records.find((r) => r.path === "jobs/found/stripe-sbe/docs/cover-letter");
    expect(doc?.body).toContain("Dear hiring manager");
  });

  it("snapshot scoped to profile returns only profile docs", async () => {
    mockDatabaseRows = [jobRow("p-stripe", "Stripe — SBE", "Found", { company: "Stripe" })];
    mockBlocks.set("p-stripe", []);
    mockBlocks.set("test-profile", [
      childPage("doc-resume", "resume"),
      childPage("doc-criteria", "criteria"),
    ]);
    mockBlocks.set("doc-resume", [paragraph("CV body")]);
    mockBlocks.set("doc-criteria", [paragraph("remote, IC, $$$")]);

    const records = await backend.snapshot!("profile");
    const paths = records.map((r) => r.path).sort();

    expect(paths).toEqual(["profile/criteria", "profile/resume"]);
    expect(records.every((r) => r.type === "notion:page")).toBe(true);
    expect(records.find((r) => r.path === "profile/criteria")?.body).toContain("remote");
  });

  it("snapshot of an empty stage returns no records for that stage", async () => {
    mockDatabaseRows = [jobRow("p-stripe", "Stripe — SBE", "Found", { company: "Stripe" })];
    mockBlocks.set("p-stripe", []);

    const records = await backend.snapshot!("jobs/applied");
    expect(records).toEqual([]);
  });

  it("snapshot omits empty body and empty fields", async () => {
    mockDatabaseRows = [jobRow("p-bare", "Bare — Job", "Found")]; // no company/url/location/tags
    mockBlocks.set("p-bare", []);

    const records = await backend.snapshot!("jobs/found");
    const job = records.find((r) => r.path === "jobs/found/bare-job");
    expect(job).toBeDefined();
    expect(job?.body).toBeUndefined();
    expect(job?.fields).toBeUndefined();
  });
});

describe("SlugMap", () => {
  it("slugifies titles correctly", () => {
    const { SlugMap } = require("./slug-map");
    expect(SlugMap.slugify("Stripe — Senior Backend Engineer")).toBe("stripe-senior-backend-engineer");
    expect(SlugMap.slugify("Google ML Engineer")).toBe("google-ml-engineer");
    expect(SlugMap.slugify("   Hello   World   ")).toBe("hello-world");
  });
});

describe("parsePath", () => {
  it("parses profile paths", () => {
    const { parsePath } = require("./constants");
    expect(parsePath("profile/resume")).toEqual({ root: "profile", subDoc: "resume" });
    expect(parsePath("profile")).toEqual({ root: "profile", subDoc: undefined });
  });

  it("parses job paths", () => {
    const { parsePath } = require("./constants");
    expect(parsePath("jobs/found/stripe-sbe")).toEqual({
      root: "jobs",
      stage: "found",
      identifier: "stripe-sbe",
      subDoc: undefined,
    });
  });

  it("parses sub-document paths", () => {
    const { parsePath } = require("./constants");
    expect(parsePath("jobs/found/stripe-sbe/notes")).toEqual({
      root: "jobs",
      stage: "found",
      identifier: "stripe-sbe",
      subDoc: "notes",
    });
  });

  it("parses doc paths", () => {
    const { parsePath } = require("./constants");
    expect(parsePath("jobs/found/stripe-sbe/docs/cover-letter")).toEqual({
      root: "jobs",
      stage: "found",
      identifier: "stripe-sbe",
      subDoc: "cover-letter",
      isDoc: true,
    });
  });
});
