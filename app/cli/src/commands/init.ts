import * as p from "@clack/prompts";
import { loadConfig, saveConfig } from "../config.js";
import { loadPlugin } from "../plugin-loader.js";
import { defaultMappings as linearMappings } from "@trak/linear";
import { defaultMappings as notionMappings, NotionBackend } from "@trak/notion";
import { install, VALID_TOOL_IDS } from "@trak/skills";

const PLUGIN_DEFAULT_MAPPINGS: Record<string, Record<string, string>> = {
  linear: linearMappings,
  notion: notionMappings,
};

const BACKEND_OPTIONS = [
  { value: "linear", label: "Linear" },
  { value: "notion", label: "Notion" },
];

export async function initHandler(args: { agents?: string } = {}): Promise<void> {
  const existing = loadConfig();
  const isReconfigure = !!existing.backend;

  p.intro("trak — job hunting CLI");

  let backend: string;
  let apiKey: string;
  let backendSpecificId: string; // teamId for Linear, workspacePageId for Notion

  if (isReconfigure) {
    // --- Reconfiguration mode ---
    p.note(`Existing config found (backend: ${existing.backend}).`);

    const existingBackendConfig = existing[existing.backend] as Record<string, unknown> | undefined;

    const changeBackend = await p.confirm({
      message: `Do you want to use a different backend? (currently: ${existing.backend})`,
      initialValue: false,
    });
    if (p.isCancel(changeBackend)) { p.cancel("Setup cancelled."); process.exit(0); }

    if (changeBackend) {
      const selectedBackend = await p.select({
        message: "Select your PM backend",
        options: BACKEND_OPTIONS,
      });
      if (p.isCancel(selectedBackend)) { p.cancel("Setup cancelled."); process.exit(0); }
      backend = selectedBackend as string;

      const newApiKey = await p.password({
        message: `Enter your ${backend === "notion" ? "Notion" : "Linear"} API key`,
        validate: (v) => { if (!v) return "API key is required"; },
      });
      if (p.isCancel(newApiKey)) { p.cancel("Setup cancelled."); process.exit(0); }
      apiKey = newApiKey as string;

      const idPrompt = backend === "notion"
        ? { message: "Enter a Notion page ID to use as the workspace root", placeholder: "e.g. 1234abcd-5678-..." }
        : { message: "Enter your team ID", placeholder: "e.g. abc-123" };

      const newId = await p.text({
        ...idPrompt,
        validate: (v) => { if (!v) return `${backend === "notion" ? "Page ID" : "Team ID"} is required`; },
      });
      if (p.isCancel(newId)) { p.cancel("Setup cancelled."); process.exit(0); }
      backendSpecificId = newId as string;
    } else {
      backend = existing.backend;

      const changeApiKey = await p.confirm({
        message: "Do you want to change your API key? (currently set)",
        initialValue: false,
      });
      if (p.isCancel(changeApiKey)) { p.cancel("Setup cancelled."); process.exit(0); }

      if (changeApiKey) {
        const newApiKey = await p.password({
          message: "Enter your new API key",
          validate: (v) => { if (!v) return "API key is required"; },
        });
        if (p.isCancel(newApiKey)) { p.cancel("Setup cancelled."); process.exit(0); }
        apiKey = newApiKey as string;
      } else {
        apiKey = (existingBackendConfig?.apiKey as string) || "";
      }

      const existingId = backend === "notion"
        ? (existingBackendConfig?.workspacePageId as string) || ""
        : (existingBackendConfig?.teamId as string) || "";
      const idLabel = backend === "notion" ? "workspace page ID" : "team ID";

      const changeId = await p.confirm({
        message: `Do you want to change your ${idLabel}? (currently: ${existingId})`,
        initialValue: false,
      });
      if (p.isCancel(changeId)) { p.cancel("Setup cancelled."); process.exit(0); }

      if (changeId) {
        const newId = await p.text({
          message: `Enter your new ${idLabel}`,
          defaultValue: existingId || undefined,
          validate: (v) => { if (!v) return `${idLabel} is required`; },
        });
        if (p.isCancel(newId)) { p.cancel("Setup cancelled."); process.exit(0); }
        backendSpecificId = newId as string;
      } else {
        backendSpecificId = existingId;
      }
    }
  } else {
    // --- Fresh setup mode ---
    const selectedBackend = await p.select({
      message: "Select your PM backend",
      options: BACKEND_OPTIONS,
      initialValue: "linear",
    });
    if (p.isCancel(selectedBackend)) { p.cancel("Setup cancelled."); process.exit(0); }
    backend = selectedBackend as string;

    const newApiKey = await p.password({
      message: `Enter your ${backend === "notion" ? "Notion integration" : "Linear"} API key`,
      validate: (v) => { if (!v) return "API key is required"; },
    });
    if (p.isCancel(newApiKey)) { p.cancel("Setup cancelled."); process.exit(0); }
    apiKey = newApiKey as string;

    if (backend === "notion") {
      const newId = await p.text({
        message: "Enter a Notion page ID to use as the workspace root",
        placeholder: "e.g. 1234abcd-5678-...",
        validate: (v) => { if (!v) return "Page ID is required"; },
      });
      if (p.isCancel(newId)) { p.cancel("Setup cancelled."); process.exit(0); }
      backendSpecificId = newId as string;
    } else {
      const newId = await p.text({
        message: "Enter your Linear team ID",
        placeholder: "e.g. abc-123",
        validate: (v) => { if (!v) return "Team ID is required"; },
      });
      if (p.isCancel(newId)) { p.cancel("Setup cancelled."); process.exit(0); }
      backendSpecificId = newId as string;
    }
  }

  const s = p.spinner();

  // Build credentials and config based on backend
  const credentials: Record<string, string> = { apiKey };
  let backendConfig: Record<string, unknown>;

  if (backend === "notion") {
    credentials.workspacePageId = backendSpecificId;
    backendConfig = { apiKey, workspacePageId: backendSpecificId };
  } else {
    credentials.teamId = backendSpecificId;
    backendConfig = { apiKey, teamId: backendSpecificId };
  }

  s.start("Validating credentials");
  const config = {
    ...existing,
    backend,
    mappings: PLUGIN_DEFAULT_MAPPINGS[backend] ?? {},
    [backend]: backendConfig,
  };

  let plugin;
  try {
    plugin = loadPlugin(config);
    await plugin.authenticate(credentials);
    s.stop("Credentials validated");
  } catch (err) {
    s.stop("Validation failed");
    p.log.error((err as Error).message);
    if (backend === "notion") {
      p.note(
        "Check your API key and ensure the integration has access to the workspace page.\nCreate an integration at: https://www.notion.so/my-integrations",
        "Authentication failed"
      );
    } else {
      p.note(
        "Check your API key and team ID, then try again.\nYou can find your API key at: https://linear.app/settings/api",
        "Authentication failed"
      );
    }
    process.exit(1);
  }

  // Save config only after successful validation
  s.start("Saving configuration");
  saveConfig(config);
  s.stop("Configuration saved to ~/.trak/config.json");

  // Scaffold
  const scaffoldLabel = backend === "notion"
    ? "Creating database and profile pages"
    : "Creating workflow states and profile documents";
  s.start(scaffoldLabel);
  try {
    if (plugin.scaffold) {
      await plugin.scaffold();

      // For Notion, persist scaffolded IDs back to config
      if (backend === "notion" && plugin instanceof NotionBackend) {
        const ids = plugin.getScaffoldedIds();
        const updatedConfig = {
          ...config,
          [backend]: {
            ...backendConfig,
            databaseId: ids.databaseId,
            profilePageId: ids.profilePageId,
          },
        };
        saveConfig(updatedConfig);
      }
    }
    s.stop("Workspace scaffolded");
  } catch (err) {
    s.stop("Scaffolding failed");
    const message = (err as Error).message;
    if (message.includes("permission") || message.includes("forbidden") || message.includes("unauthorized")) {
      if (backend === "notion") {
        p.log.error(
          "Your integration doesn't have permission to create pages in the workspace.\n" +
          "Make sure the integration is connected to the workspace page in Notion."
        );
      } else {
        p.log.error(
          "Your API key doesn't have permission to create workflow states.\n" +
          "Please ask a team admin or create them manually in Linear Settings > Workflow."
        );
      }
    } else {
      p.log.error(`Scaffolding error: ${message}`);
    }
    p.note(
      "Config was saved, but workspace setup is incomplete.\nRe-run `trak init` to retry scaffolding.",
      "Partial setup"
    );
  }

  // Set up agent skills and slash commands
  let toolIds: string[] | null = null;

  if (args.agents) {
    if (args.agents.toLowerCase() === "all") {
      toolIds = VALID_TOOL_IDS;
    } else {
      toolIds = args.agents.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
      const invalid = toolIds.filter((t) => !VALID_TOOL_IDS.includes(t));
      if (invalid.length > 0) {
        p.note(`Unknown tool(s): ${invalid.join(", ")}\nAvailable: ${VALID_TOOL_IDS.join(", ")}`, "Warning");
        toolIds = toolIds.filter((t) => VALID_TOOL_IDS.includes(t));
      }
    }
  } else {
    const toolOptions = VALID_TOOL_IDS.map((id) => ({
      value: id,
      label: id,
    }));

    const selectedTools = await p.multiselect({
      message: "Which AI agents do you use? (select with space, enter to confirm)",
      options: toolOptions,
      initialValues: ["claude"],
      required: false,
    });

    if (!p.isCancel(selectedTools) && selectedTools.length > 0) {
      toolIds = selectedTools as string[];
    }
  }

  if (toolIds && toolIds.length > 0) {
    s.start("Installing skills");
    try {
      const results = install(process.cwd(), toolIds, true);
      const total = results.reduce((n, r) => n + r.skillsWritten, 0);
      s.stop(`${total} skills installed for ${results.length} agent(s)`);
    } catch {
      s.stop("Skipped skill setup");
    }
  }

  const summaryLines = [
    `Backend:  ${config.backend}`,
  ];
  if (backend === "notion") {
    summaryLines.push(`Page ID:  ${backendSpecificId}`);
  } else {
    summaryLines.push(`Team ID:  ${backendSpecificId}`);
  }
  summaryLines.push(
    `Config:   ~/.trak/config.json`,
    "",
    "Next steps (run with your AI agent):",
    "  1. Parse your resume:  trak write profile/resume",
    "  2. Set your criteria:  trak write profile/criteria",
    "  3. Start searching:    /trak:search",
  );

  p.note(summaryLines.join("\n"), "Setup complete");
  p.outro("Happy hunting!");
}
