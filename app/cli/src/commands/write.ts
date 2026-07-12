import { readFileSync } from "fs";
import { resolveType } from "../resolver.js";
import { loadAuthenticatedPlugin } from "../auth.js";
import { outputError } from "../output.js";
import { getCacheContext, withCacheInvalidation } from "../cache-store.js";
import { validateJobDetails } from "@trak/core";

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of Bun.stdin.stream()) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf-8").trimEnd();
}

export async function writeHandler(args: {
  path: string;
  data?: string;
  file?: string;
  append?: boolean;
  noValidate?: boolean;
}): Promise<void> {
  try {
    let content: string;

    if (args.file) {
      content = readFileSync(args.file, "utf-8");
    } else if (args.data) {
      content = args.data;
    } else if (!process.stdin.isTTY) {
      content = await readStdin();
    } else {
      outputError("No input provided. Use --data, --file, or pipe via stdin.");
      return;
    }

    const { plugin, config } = await loadAuthenticatedPlugin();
    const type = resolveType(args.path, config.mappings);

    // Validate job details when writing issues (unless bypassed)
    let data: unknown = content;
    if ((type === "linear:issue" || type === "notion:database-row") && !args.noValidate) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        outputError("Invalid JSON: job details must be valid JSON");
        return;
      }
      const result = validateJobDetails(parsed);
      if (!result.success) {
        outputError(result.error);
        return;
      }
      data = result.data;
    }

    await withCacheInvalidation(getCacheContext(config), [args.path], () =>
      plugin.write(args.path, type, data, { append: args.append }),
    );
    console.log(`Written: ${args.path}`);
  } catch (err) {
    outputError((err as Error).message);
  }
}
