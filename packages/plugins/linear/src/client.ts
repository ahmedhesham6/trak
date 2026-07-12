import { LinearClient, type WorkflowState, type Issue, type IssueConnection } from "@linear/sdk";
import { STAGE_TO_STATE_NAME, STAGE_TO_STATE_TYPE, STAGE_TO_COLOR, PIPELINE_STAGES } from "./constants.js";
import { SlugMap } from "./slug-map.js";

/**
 * Fetch all issues across all pages of a connection, deduplicated by ID.
 */
export async function fetchAllIssues(connection: IssueConnection): Promise<Issue[]> {
  const seen = new Set<string>();
  const all: Issue[] = [];

  // fetchNext() on the Linear SDK returns cumulative nodes (all previous + next page)
  // So we only need to call it until hasNextPage is false, then take the final .nodes
  let current = connection;
  while (current.pageInfo.hasNextPage) {
    current = await current.fetchNext();
  }

  // Deduplicate by ID (safety net)
  for (const issue of current.nodes) {
    if (!seen.has(issue.id)) {
      seen.add(issue.id);
      all.push(issue);
    }
  }

  return all;
}

export interface LinearContext {
  client: LinearClient;
  teamId: string;
  projectId?: string;
  /** Workflow state ID by lowercase directory name */
  stateMap: Map<string, string>;
  /** Workflow state name by ID (for reverse lookup) */
  stateNameById: Map<string, string>;
  /** Slug → Linear issue ID mapping */
  slugs: SlugMap;
}

export async function initClient(credentials: Record<string, string>): Promise<LinearContext> {
  const { apiKey, teamId, projectId } = credentials;

  if (!apiKey) {
    throw new Error("Linear authentication failed: apiKey is required");
  }
  if (!teamId) {
    throw new Error("Linear authentication failed: teamId is required");
  }

  const client = new LinearClient({ apiKey });

  // Validate the API key
  try {
    await client.viewer;
  } catch {
    throw new Error("Linear authentication failed: invalid API key");
  }

  // Fetch and cache workflow states for the team
  // Resolve the team to get its UUID (teamId may be a slug like "AHM")
  const team = await client.team(teamId);
  const resolvedTeamId = team.id;
  const statesConnection = await team.states();
  const states: WorkflowState[] = statesConnection.nodes;

  const stateMap = new Map<string, string>();
  const stateNameById = new Map<string, string>();

  for (const state of states) {
    const lowerName = state.name.toLowerCase();
    stateMap.set(lowerName, state.id);
    stateNameById.set(state.id, state.name);

    // Also map by directory-style name (e.g., "did not fit" -> "did-not-fit")
    const dirName = lowerName.replace(/\s+/g, "-");
    if (dirName !== lowerName) {
      stateMap.set(dirName, state.id);
    }
  }

  // Warn about missing pipeline states
  const missing: string[] = [];
  for (const stage of PIPELINE_STAGES) {
    if (!stateMap.has(stage)) {
      missing.push(STAGE_TO_STATE_NAME[stage] || stage);
    }
  }
  if (missing.length > 0) {
    console.warn(`[trak:linear] Warning: missing workflow states: ${missing.join(", ")}`);
  }

  const slugs = new SlugMap();

  return { client, teamId: resolvedTeamId, projectId, stateMap, stateNameById, slugs };
}

/**
 * Create any missing pipeline workflow states in the Linear team.
 * Idempotent — skips states that already exist (case-insensitive match).
 * Returns the list of state names that were created.
 */
export async function scaffoldStates(ctx: LinearContext): Promise<string[]> {
  const created: string[] = [];

  for (const stage of PIPELINE_STAGES) {
    if (ctx.stateMap.has(stage)) continue;

    const name = STAGE_TO_STATE_NAME[stage] || stage;
    const type = STAGE_TO_STATE_TYPE[stage] || "started";
    const color = STAGE_TO_COLOR[stage] || "#bec2c8";

    const payload = await ctx.client.createWorkflowState({
      name,
      teamId: ctx.teamId,
      type,
      color,
    });

    const state = await payload.workflowState;
    if (state) {
      ctx.stateMap.set(stage, state.id);
      ctx.stateNameById.set(state.id, state.name);
      const dirName = state.name.toLowerCase().replace(/\s+/g, "-");
      if (dirName !== state.name.toLowerCase()) {
        ctx.stateMap.set(dirName, state.id);
      }
    }

    created.push(name);
  }

  return created;
}
