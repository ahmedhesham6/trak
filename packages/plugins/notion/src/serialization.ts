import type { JobDetails } from "@trak/core";
import { markdownToBlocks } from "@tryfabric/martian";
import { PROP } from "./constants.js";

// ── Property Serialization ──

type NotionPropertyValue = Record<string, unknown>;

/** Serialize a JobDetails object into Notion database property values. */
export function jobToProperties(data: JobDetails): Record<string, NotionPropertyValue> {
  const props: Record<string, NotionPropertyValue> = {};

  // Title is a required title property
  props[PROP.TITLE] = {
    title: [{ text: { content: data.title } }],
  };

  if (data.company) {
    props[PROP.COMPANY] = {
      rich_text: [{ text: { content: data.company } }],
    };
  }

  if (data.url) {
    props[PROP.URL] = { url: data.url };
  }

  if (data.location) {
    props[PROP.LOCATION] = {
      rich_text: [{ text: { content: data.location } }],
    };
  }

  if (data.salary) {
    props[PROP.SALARY] = {
      rich_text: [{ text: { content: data.salary } }],
    };
  }

  if (data.tags && data.tags.length > 0) {
    props[PROP.TAGS] = {
      multi_select: data.tags.map((t) => ({ name: t })),
    };
  }

  if (data.added) {
    props[PROP.ADDED] = { date: { start: data.added } };
  }

  if (data.reason) {
    props[PROP.REASON] = {
      rich_text: [{ text: { content: data.reason } }],
    };
  }

  if (data.source) {
    props[PROP.SOURCE] = {
      rich_text: [{ text: { content: data.source } }],
    };
  }

  return props;
}

/** Deserialize Notion database row properties into a JobDetails object. */
export function propertiesToJob(properties: Record<string, any>): JobDetails {
  const result: Record<string, unknown> = {};

  // Title
  const titleProp = properties[PROP.TITLE];
  if (titleProp?.title) {
    result.title = titleProp.title.map((t: any) => t.plain_text).join("");
  }

  // Company
  const companyProp = properties[PROP.COMPANY];
  if (companyProp?.rich_text?.length) {
    result.company = companyProp.rich_text.map((t: any) => t.plain_text).join("");
  }

  // URL
  const urlProp = properties[PROP.URL];
  if (urlProp?.url) {
    result.url = urlProp.url;
  }

  // Location
  const locationProp = properties[PROP.LOCATION];
  if (locationProp?.rich_text?.length) {
    result.location = locationProp.rich_text.map((t: any) => t.plain_text).join("");
  }

  // Salary
  const salaryProp = properties[PROP.SALARY];
  if (salaryProp?.rich_text?.length) {
    result.salary = salaryProp.rich_text.map((t: any) => t.plain_text).join("");
  }

  // Tags
  const tagsProp = properties[PROP.TAGS];
  if (tagsProp?.multi_select?.length) {
    result.tags = tagsProp.multi_select.map((t: any) => t.name);
  }

  // Added
  const addedProp = properties[PROP.ADDED];
  if (addedProp?.date?.start) {
    result.added = addedProp.date.start;
  }

  // Reason
  const reasonProp = properties[PROP.REASON];
  if (reasonProp?.rich_text?.length) {
    result.reason = reasonProp.rich_text.map((t: any) => t.plain_text).join("");
  }

  // Source
  const sourceProp = properties[PROP.SOURCE];
  if (sourceProp?.rich_text?.length) {
    result.source = sourceProp.rich_text.map((t: any) => t.plain_text).join("");
  }

  // Stage (included in properties but not part of JobDetails — skip)

  return result as JobDetails;
}

// ── Markdown ↔ Blocks ──

/** Convert a markdown string to Notion block objects for page body. */
export function mdToBlocks(markdown: string): any[] {
  if (!markdown.trim()) return [];
  return markdownToBlocks(markdown) as any[];
}

/** Convert Notion block objects back to a markdown string. */
export function blocksToMarkdown(blocks: any[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    const type = block.type;

    switch (type) {
      case "paragraph":
        lines.push(richTextToMd(block.paragraph?.rich_text));
        lines.push("");
        break;

      case "heading_1":
        lines.push(`# ${richTextToMd(block.heading_1?.rich_text)}`);
        lines.push("");
        break;

      case "heading_2":
        lines.push(`## ${richTextToMd(block.heading_2?.rich_text)}`);
        lines.push("");
        break;

      case "heading_3":
        lines.push(`### ${richTextToMd(block.heading_3?.rich_text)}`);
        lines.push("");
        break;

      case "bulleted_list_item":
        lines.push(`- ${richTextToMd(block.bulleted_list_item?.rich_text)}`);
        break;

      case "numbered_list_item":
        lines.push(`1. ${richTextToMd(block.numbered_list_item?.rich_text)}`);
        break;

      case "to_do":
        const checked = block.to_do?.checked ? "x" : " ";
        lines.push(`- [${checked}] ${richTextToMd(block.to_do?.rich_text)}`);
        break;

      case "toggle":
        lines.push(`- ${richTextToMd(block.toggle?.rich_text)}`);
        break;

      case "code":
        const lang = block.code?.language || "";
        lines.push(`\`\`\`${lang}`);
        lines.push(richTextToMd(block.code?.rich_text));
        lines.push("```");
        lines.push("");
        break;

      case "quote":
        const quoteText = richTextToMd(block.quote?.rich_text);
        for (const line of quoteText.split("\n")) {
          lines.push(`> ${line}`);
        }
        lines.push("");
        break;

      case "divider":
        lines.push("---");
        lines.push("");
        break;

      case "callout":
        lines.push(`> ${richTextToMd(block.callout?.rich_text)}`);
        lines.push("");
        break;

      case "image":
        const url = block.image?.file?.url || block.image?.external?.url || "";
        const caption = richTextToMd(block.image?.caption);
        lines.push(`![${caption}](${url})`);
        lines.push("");
        break;

      case "bookmark":
        lines.push(block.bookmark?.url || "");
        lines.push("");
        break;

      default:
        // For unsupported block types, try to extract any rich_text
        const content = block[type]?.rich_text;
        if (content) {
          lines.push(richTextToMd(content));
          lines.push("");
        }
        break;
    }
  }

  return lines.join("\n").trimEnd();
}

/** Convert Notion rich text array to markdown string. */
function richTextToMd(richText: any[] | undefined): string {
  if (!richText || richText.length === 0) return "";

  return richText
    .map((rt: any) => {
      let text = rt.plain_text || "";
      const annotations = rt.annotations;
      if (!annotations) return text;

      if (annotations.code) text = `\`${text}\``;
      if (annotations.bold) text = `**${text}**`;
      if (annotations.italic) text = `*${text}*`;
      if (annotations.strikethrough) text = `~~${text}~~`;

      // Handle links
      if (rt.href) text = `[${text}](${rt.href})`;

      return text;
    })
    .join("");
}
