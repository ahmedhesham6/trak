export const PIPELINE_STAGES = [
  "found",
  "reviewing",
  "applied",
  "interview",
  "offer",
  "did-not-fit",
  "rejected",
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

/** Map directory names to Notion Select option names (title-case). */
export const STAGE_TO_SELECT_NAME: Record<string, string> = {
  found: "Found",
  reviewing: "Reviewing",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  "did-not-fit": "Did Not Fit",
  rejected: "Rejected",
};

/** Reverse map: select name (lowercased) → directory name. */
export const SELECT_NAME_TO_STAGE: Record<string, string> = {};
for (const [stage, name] of Object.entries(STAGE_TO_SELECT_NAME)) {
  SELECT_NAME_TO_STAGE[name.toLowerCase()] = stage;
  SELECT_NAME_TO_STAGE[name.toLowerCase().replace(/\s+/g, "-")] = stage;
}

/** Colors for Stage select options. */
export const STAGE_TO_COLOR: Record<string, string> = {
  found: "default",
  reviewing: "blue",
  applied: "purple",
  interview: "yellow",
  offer: "green",
  "did-not-fit": "gray",
  rejected: "red",
};

/** Prefix for doc child pages to distinguish from comment child pages. */
export const DOC_PREFIX = "doc:";

/** Profile documents to scaffold during init. */
export const PROFILE_DOCUMENTS = ["profile/resume", "profile/criteria"] as const;

/** Notion property names used in the jobs database. */
export const PROP = {
  TITLE: "Title",
  COMPANY: "Company",
  URL: "URL",
  LOCATION: "Location",
  SALARY: "Salary",
  TAGS: "Tags",
  ADDED: "Added",
  REASON: "Reason",
  SOURCE: "Source",
  STAGE: "Stage",
} as const;

export interface ParsedPath {
  root: string;
  stage?: string;
  identifier?: string;
  subDoc?: string;
  isDoc?: boolean;
}

export function parsePath(path: string): ParsedPath {
  const segments = path.replace(/^\/+|\/+$/g, "").split("/");
  const root = segments[0];

  if (root === "profile") {
    return { root, subDoc: segments[1] };
  }

  // jobs/<stage>/<identifier>/docs/<docName>
  if (segments[3] === "docs") {
    return {
      root,
      stage: segments[1],
      identifier: segments[2],
      subDoc: segments[4],
      isDoc: true,
    };
  }

  // jobs/<stage>/<identifier>/<subDoc>
  return {
    root,
    stage: segments[1],
    identifier: segments[2],
    subDoc: segments[3],
  };
}
