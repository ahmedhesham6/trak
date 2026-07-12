import { describe, it, expect } from "bun:test";
import { jobToProperties, propertiesToJob, mdToBlocks, blocksToMarkdown } from "./serialization";

describe("jobToProperties", () => {
  it("serializes a full job to Notion properties", () => {
    const props = jobToProperties({
      title: "Senior Backend Engineer",
      company: "Stripe",
      url: "https://stripe.com/jobs/123",
      location: "San Francisco",
      salary: "$200k-300k",
      tags: ["backend", "python"],
      added: "2026-04-01",
      reason: "good fit",
      source: "LinkedIn",
    });

    expect(props.Title).toEqual({ title: [{ text: { content: "Senior Backend Engineer" } }] });
    expect(props.Company).toEqual({ rich_text: [{ text: { content: "Stripe" } }] });
    expect(props.URL).toEqual({ url: "https://stripe.com/jobs/123" });
    expect(props.Location).toEqual({ rich_text: [{ text: { content: "San Francisco" } }] });
    expect(props.Salary).toEqual({ rich_text: [{ text: { content: "$200k-300k" } }] });
    expect(props.Tags).toEqual({ multi_select: [{ name: "backend" }, { name: "python" }] });
    expect(props.Added).toEqual({ date: { start: "2026-04-01" } });
    expect(props.Reason).toEqual({ rich_text: [{ text: { content: "good fit" } }] });
    expect(props.Source).toEqual({ rich_text: [{ text: { content: "LinkedIn" } }] });
  });

  it("omits optional fields when not present", () => {
    const props = jobToProperties({
      title: "Engineer",
      company: "Acme",
    });

    expect(props.Title).toBeDefined();
    expect(props.Company).toBeDefined();
    expect(props.URL).toBeUndefined();
    expect(props.Location).toBeUndefined();
    expect(props.Tags).toBeUndefined();
  });
});

describe("propertiesToJob", () => {
  it("deserializes Notion properties to JobDetails", () => {
    const properties = {
      Title: { title: [{ plain_text: "Senior Backend Engineer" }] },
      Company: { rich_text: [{ plain_text: "Stripe" }] },
      URL: { url: "https://stripe.com/jobs/123" },
      Location: { rich_text: [{ plain_text: "San Francisco" }] },
      Salary: { rich_text: [{ plain_text: "$200k-300k" }] },
      Tags: { multi_select: [{ name: "backend" }, { name: "python" }] },
      Added: { date: { start: "2026-04-01" } },
      Reason: { rich_text: [{ plain_text: "good fit" }] },
      Source: { rich_text: [{ plain_text: "LinkedIn" }] },
      Stage: { select: { name: "Found" } },
    };

    const job = propertiesToJob(properties);

    expect(job.title).toBe("Senior Backend Engineer");
    expect(job.company).toBe("Stripe");
    expect(job.url).toBe("https://stripe.com/jobs/123");
    expect(job.location).toBe("San Francisco");
    expect(job.salary).toBe("$200k-300k");
    expect(job.tags).toEqual(["backend", "python"]);
    expect(job.added).toBe("2026-04-01");
    expect(job.reason).toBe("good fit");
    expect(job.source).toBe("LinkedIn");
  });

  it("handles missing optional properties", () => {
    const properties = {
      Title: { title: [{ plain_text: "Engineer" }] },
      Company: { rich_text: [{ plain_text: "Acme" }] },
      URL: { url: null },
      Location: { rich_text: [] },
      Salary: { rich_text: [] },
      Tags: { multi_select: [] },
      Added: { date: null },
      Reason: { rich_text: [] },
      Source: { rich_text: [] },
      Stage: { select: null },
    };

    const job = propertiesToJob(properties);
    expect(job.title).toBe("Engineer");
    expect(job.company).toBe("Acme");
    expect(job.url).toBeUndefined();
    expect(job.location).toBeUndefined();
    expect(job.tags).toBeUndefined();
  });
});

describe("serialization round-trip", () => {
  it("preserves job data through properties serialize/deserialize", () => {
    const original = {
      title: "ML Engineer",
      company: "Google",
      url: "https://google.com/jobs",
      location: "NYC",
      salary: "$250k",
      tags: ["ml", "python", "tensorflow"],
      added: "2026-03-15",
      source: "Referral",
    };

    const notionProps = jobToProperties(original);

    // Simulate Notion's response format (add plain_text to title/rich_text)
    const responseProps: any = {};
    for (const [key, value] of Object.entries(notionProps)) {
      const v = value as any;
      if (v.title) {
        responseProps[key] = { title: v.title.map((t: any) => ({ plain_text: t.text.content })) };
      } else if (v.rich_text) {
        responseProps[key] = { rich_text: v.rich_text.map((t: any) => ({ plain_text: t.text.content })) };
      } else if (v.url !== undefined) {
        responseProps[key] = { url: v.url };
      } else if (v.multi_select) {
        responseProps[key] = { multi_select: v.multi_select };
      } else if (v.date) {
        responseProps[key] = { date: v.date };
      } else {
        responseProps[key] = v;
      }
    }

    const result = propertiesToJob(responseProps);
    expect(result.title).toBe(original.title);
    expect(result.company).toBe(original.company);
    expect(result.url).toBe(original.url);
    expect(result.location).toBe(original.location);
    expect(result.salary).toBe(original.salary);
    expect(result.tags).toEqual(original.tags);
    expect(result.added).toBe(original.added);
    expect(result.source).toBe(original.source);
  });
});

describe("mdToBlocks", () => {
  it("converts markdown to Notion blocks", () => {
    const blocks = mdToBlocks("# Hello\n\nSome text");
    expect(blocks.length).toBeGreaterThan(0);
  });

  it("returns empty array for empty string", () => {
    expect(mdToBlocks("")).toEqual([]);
    expect(mdToBlocks("  ")).toEqual([]);
  });
});

describe("blocksToMarkdown", () => {
  it("converts paragraph blocks to markdown", () => {
    const blocks = [
      {
        type: "paragraph",
        paragraph: {
          rich_text: [{ plain_text: "Hello world", annotations: {} }],
        },
      },
    ];
    expect(blocksToMarkdown(blocks)).toBe("Hello world");
  });

  it("converts heading blocks to markdown", () => {
    const blocks = [
      {
        type: "heading_1",
        heading_1: {
          rich_text: [{ plain_text: "Title", annotations: {} }],
        },
      },
    ];
    expect(blocksToMarkdown(blocks)).toBe("# Title");
  });

  it("converts code blocks to markdown", () => {
    const blocks = [
      {
        type: "code",
        code: {
          language: "typescript",
          rich_text: [{ plain_text: "const x = 1;", annotations: {} }],
        },
      },
    ];
    const md = blocksToMarkdown(blocks);
    expect(md).toContain("```typescript");
    expect(md).toContain("const x = 1;");
    expect(md).toContain("```");
  });

  it("handles bold and italic annotations", () => {
    const blocks = [
      {
        type: "paragraph",
        paragraph: {
          rich_text: [
            { plain_text: "bold", annotations: { bold: true } },
            { plain_text: " and ", annotations: {} },
            { plain_text: "italic", annotations: { italic: true } },
          ],
        },
      },
    ];
    expect(blocksToMarkdown(blocks)).toBe("**bold** and *italic*");
  });

  it("converts bulleted list items", () => {
    const blocks = [
      {
        type: "bulleted_list_item",
        bulleted_list_item: {
          rich_text: [{ plain_text: "Item one", annotations: {} }],
        },
      },
      {
        type: "bulleted_list_item",
        bulleted_list_item: {
          rich_text: [{ plain_text: "Item two", annotations: {} }],
        },
      },
    ];
    expect(blocksToMarkdown(blocks)).toBe("- Item one\n- Item two");
  });

  it("converts divider blocks", () => {
    const blocks = [{ type: "divider" }];
    expect(blocksToMarkdown(blocks)).toBe("---");
  });

  it("returns empty string for empty blocks", () => {
    expect(blocksToMarkdown([])).toBe("");
  });
});
