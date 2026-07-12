export const defaultMappings: Record<string, string> = {
  "profile/*": "notion:page",
  "jobs/*/*": "notion:database-row",
  "jobs/*/*/docs/*": "notion:child-page",
  "jobs/*/*/*": "notion:child-page",
};
