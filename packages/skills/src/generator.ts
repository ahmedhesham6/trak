import type { SkillTemplate } from "./types.js";

export function generateSkillFile(
  template: SkillTemplate,
  generatedByVersion: string,
): string {
  return `---
name: ${template.name}
description: ${template.description}
license: ${template.license ?? "MIT"}
metadata:
  author: ${template.metadata?.author ?? "trak"}
  version: "${template.metadata?.version ?? "1.0"}"
  generatedBy: "${generatedByVersion}"
---

${template.instructions}
`;
}
