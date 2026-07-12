import type { JobDetails } from "@trak/core";

const DESCRIPTION_KEY = "description";
const TAGS_KEY = "tags";
const TITLE_KEY = "title";

/**
 * Serialize structured job details into markdown `**key**: value` format.
 * Title is excluded (stored as issue title). Description goes last as a block.
 */
export function serializeJobDetails(data: JobDetails): string {
  const lines: string[] = [];
  const entries = Object.entries(data);

  // Metadata fields first (everything except title and description)
  for (const [key, value] of entries) {
    if (key === TITLE_KEY || key === DESCRIPTION_KEY) continue;
    if (value === undefined || value === null) continue;

    if (key === TAGS_KEY && Array.isArray(value)) {
      if (value.length > 0) {
        lines.push(`**${key}**: ${value.join(", ")}`);
      }
    } else if (Array.isArray(value)) {
      lines.push(`**${key}**: ${value.join(", ")}`);
    } else {
      lines.push(`**${key}**: ${String(value)}`);
    }
  }

  // Description last as a trailing block
  if (data.description) {
    if (lines.length > 0) lines.push("");
    lines.push(`**${DESCRIPTION_KEY}**:`);
    lines.push(data.description);
  }

  return lines.join("\n");
}

/**
 * Parse markdown `**key**: value` format back into structured job details.
 * Lenient: unknown keys preserved, missing fields default to undefined.
 */
export function parseJobDetails(title: string, body: string): JobDetails {
  const result: Record<string, unknown> = { title };

  if (!body || !body.trim()) {
    return result as JobDetails;
  }

  const lines = body.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Check for **description**: block (multiline)
    const descHeaderMatch = line.match(/^\*\*description\*\*:\s*$/);
    if (descHeaderMatch) {
      // Rest of the body is the description
      i++;
      const descLines: string[] = [];
      while (i < lines.length) {
        descLines.push(lines[i]);
        i++;
      }
      result.description = descLines.join("\n").trimEnd();
      continue;
    }

    // Check for **key**: value (single line)
    const kvMatch = line.match(/^\*\*([^*]+)\*\*:\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1].trim();
      const value = kvMatch[2].trim();

      if (key === TITLE_KEY) {
        // Title comes from the issue title, skip if in body
        i++;
        continue;
      }

      if (key === TAGS_KEY) {
        result.tags = value
          ? value.split(",").map((t) => t.trim()).filter(Boolean)
          : [];
      } else if (key === DESCRIPTION_KEY) {
        // Single-line description (description on same line as key)
        result.description = value;
      } else {
        result[key] = value;
      }

      i++;
      continue;
    }

    // Skip empty/unrecognized lines
    i++;
  }

  return result as JobDetails;
}
