export const TRAK_TAG_PREFIX = "[trak:";
export const TRAK_TAG_SUFFIX = "]";
export const TRAK_DOC_PREFIX = "trak:";
export const MOVE_REASON_TAG = "move-reason";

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

/** Map directory names to expected Linear workflow state names (title-case). */
export const STAGE_TO_STATE_NAME: Record<string, string> = {
  found: "Found",
  reviewing: "Reviewing",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  "did-not-fit": "Did Not Fit",
  rejected: "Rejected",
};

/** Linear workflow state type for each pipeline stage. */
export const STAGE_TO_STATE_TYPE: Record<string, string> = {
  found: "started",
  reviewing: "started",
  applied: "started",
  interview: "started",
  offer: "started",
  "did-not-fit": "completed",
  rejected: "completed",
};

/** Default color for each pipeline stage. */
export const STAGE_TO_COLOR: Record<string, string> = {
  found: "#bec2c8",
  reviewing: "#e2e2e2",
  applied: "#5e6ad2",
  interview: "#f2c94c",
  offer: "#4cb782",
  "did-not-fit": "#95a2b3",
  rejected: "#eb5757",
};

/** Profile documents to scaffold during init. */
export const PROFILE_DOCUMENTS = ["profile/resume", "profile/criteria"] as const;

export interface ParsedPath {
  /** Top-level segment: "jobs" or "profile" */
  root: string;
  /** Pipeline stage for jobs (e.g., "found"), undefined for profile */
  stage?: string;
  /** Issue/item identifier (e.g., "job-123") */
  identifier?: string;
  /** Sub-document name (e.g., "notes", "details") */
  subDoc?: string;
  /** Whether this is an issue document (lives under docs/) */
  isDoc?: boolean;
}

export function parsePath(path: string): ParsedPath {
  const segments = path.replace(/^\/+|\/+$/g, "").split("/");
  const root = segments[0];

  if (root === "profile") {
    return {
      root,
      subDoc: segments[1],
    };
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

export function makeTag(name: string): string {
  return `${TRAK_TAG_PREFIX}${name}${TRAK_TAG_SUFFIX}`;
}

export function extractTagName(line: string): string | null {
  const trimmed = line.trim();
  if (trimmed.startsWith(TRAK_TAG_PREFIX) && trimmed.endsWith(TRAK_TAG_SUFFIX)) {
    return trimmed.slice(TRAK_TAG_PREFIX.length, -TRAK_TAG_SUFFIX.length);
  }
  return null;
}
