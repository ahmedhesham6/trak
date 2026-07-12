export const defaultMappings: Record<string, string> = {
  "profile/*": "linear:document",
  "jobs/*/*": "linear:issue",
  "jobs/*/*/docs": "linear:issue-doc-list",
  "jobs/*/*/docs/*": "linear:issue-doc",
  "jobs/*/*/*": "linear:comment",
};
