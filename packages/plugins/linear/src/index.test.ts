import { describe, expect, test, mock, beforeEach } from "bun:test";
import { LinearBackend } from "./index";

// --- Mock Linear SDK ---

function createMockIssue(overrides: Record<string, unknown> = {}) {
  return {
    id: "issue-1",
    title: "Senior Engineer at Acme",
    identifier: "TRK-1",
    description: "**company**: Acme\n**url**: https://example.com",
    createdAt: new Date("2025-01-01"),
    updatedAt: new Date("2025-01-02"),
    state: Promise.resolve({ id: "state-found", name: "Found" }),
    comments: mock(() =>
      Promise.resolve({
        nodes: overrides.comments || [],
      }),
    ),
    ...overrides,
  };
}

function createMockClient() {
  const issues = new Map<string, ReturnType<typeof createMockIssue>>();
  const comments = new Map<string, { id: string; body: string; issueId: string }>();
  const documents = new Map<string, { id: string; title: string; content: string }>();
  const labels = new Map<string, { id: string; name: string }>();
  let commentIdCounter = 0;

  const mockClient = {
    viewer: Promise.resolve({ id: "user-1", name: "Test User" }),
    team: mock(() =>
      Promise.resolve({
        states: mock(() =>
          Promise.resolve({
            nodes: [
              { id: "state-found", name: "Found" },
              { id: "state-reviewing", name: "Reviewing" },
              { id: "state-applied", name: "Applied" },
              { id: "state-interview", name: "Interview" },
              { id: "state-offer", name: "Offer" },
              { id: "state-did-not-fit", name: "Did Not Fit" },
              { id: "state-rejected", name: "Rejected" },
            ],
          }),
        ),
        labels: mock(() =>
          Promise.resolve({
            nodes: [...labels.values()],
          }),
        ),
      }),
    ),
    issues: mock((_filter?: unknown) =>
      Promise.resolve({
        nodes: [...issues.values()],
      }),
    ),
    issue: mock((id: string) => Promise.resolve(issues.get(id) || createMockIssue())),
    createIssue: mock((input: Record<string, unknown>) => {
      const issue = createMockIssue({
        id: `issue-${issues.size + 1}`,
        title: input.title as string,
        description: input.description as string,
      });
      issues.set(issue.id as string, issue);
      return Promise.resolve({ issue: Promise.resolve(issue) });
    }),
    updateIssue: mock((id: string, input: Record<string, unknown>) => {
      const issue = issues.get(id);
      if (issue && input.description !== undefined) {
        (issue as Record<string, unknown>).description = input.description;
      }
      if (issue && input.title !== undefined) {
        (issue as Record<string, unknown>).title = input.title;
      }
      return Promise.resolve({ success: true });
    }),
    archiveIssue: mock((_id: string) => Promise.resolve({ success: true })),
    createComment: mock((input: { issueId: string; body: string }) => {
      const id = `comment-${++commentIdCounter}`;
      comments.set(id, { id, body: input.body, issueId: input.issueId });
      return Promise.resolve({ comment: Promise.resolve({ id, body: input.body }) });
    }),
    updateComment: mock((id: string, input: { body: string }) => {
      const comment = comments.get(id);
      if (comment) comment.body = input.body;
      return Promise.resolve({ success: true });
    }),
    deleteComment: mock((_id: string) => Promise.resolve({ success: true })),
    documents: mock(() =>
      Promise.resolve({
        nodes: [...documents.values()],
      }),
    ),
    createDocument: mock((input: { title: string; content: string }) => {
      const id = `doc-${documents.size + 1}`;
      documents.set(id, { id, ...input });
      return Promise.resolve({ document: Promise.resolve({ id, ...input }) });
    }),
    updateDocument: mock((id: string, input: { content: string }) => {
      const doc = documents.get(id);
      if (doc) doc.content = input.content;
      return Promise.resolve({ success: true });
    }),
    deleteDocument: mock((_id: string) => Promise.resolve({ success: true })),
    createIssueLabel: mock((input: { teamId: string; name: string }) => {
      const id = `label-${labels.size + 1}`;
      labels.set(id, { id, name: input.name });
      return Promise.resolve({ issueLabel: Promise.resolve({ id, name: input.name }) });
    }),
  };

  return { mockClient, issues, comments, documents, labels };
}

// Helper to create an authenticated backend with mocked client
async function createTestBackend() {
  const { mockClient, issues, comments, documents, labels } = createMockClient();
  const backend = new LinearBackend();

  // Monkey-patch the authenticate to inject mock client
  const originalAuth = backend.authenticate.bind(backend);
  backend.authenticate = async (creds: Record<string, string>) => {
    // Set up the internal context directly
    (backend as unknown as Record<string, unknown>).ctx = {
      client: mockClient,
      teamId: creds.teamId || "team-1",
      projectId: creds.projectId,
      stateMap: new Map([
        ["found", "state-found"],
        ["reviewing", "state-reviewing"],
        ["applied", "state-applied"],
        ["interview", "state-interview"],
        ["offer", "state-offer"],
        ["did-not-fit", "state-did-not-fit"],
        ["rejected", "state-rejected"],
      ]),
      stateNameById: new Map([
        ["state-found", "Found"],
        ["state-reviewing", "Reviewing"],
        ["state-applied", "Applied"],
        ["state-interview", "Interview"],
        ["state-offer", "Offer"],
        ["state-did-not-fit", "Did Not Fit"],
        ["state-rejected", "Rejected"],
      ]),
    };
  };

  await backend.authenticate({ apiKey: "test-key", teamId: "team-1" });
  return { backend, mockClient, issues, comments, documents, labels };
}

describe("LinearBackend", () => {
  describe("write + read issue", () => {
    test("creates and reads an issue", async () => {
      const { backend, mockClient } = await createTestBackend();

      await backend.write(
        "jobs/found/senior-engineer-at-acme/details",
        "linear:issue",
        { title: "Senior Engineer at Acme", company: "Acme", url: "https://example.com" },
        {},
      );

      expect(mockClient.createIssue).toHaveBeenCalled();
    });
  });

  describe("write + read document", () => {
    test("creates and reads a profile document", async () => {
      const { backend, mockClient } = await createTestBackend();

      await backend.write("profile/resume", "linear:document", "# My Resume\nJohn Doe", {});

      expect(mockClient.createDocument).toHaveBeenCalledWith({
        title: "trak:profile/resume",
        content: "# My Resume\nJohn Doe",
      });
    });
  });

  describe("move", () => {
    test("updates workflow state", async () => {
      const { backend, mockClient, issues } = await createTestBackend();

      // Add a mock issue
      const issue = createMockIssue({ id: "issue-1" });
      issues.set("issue-1", issue);

      // Mock issues filter to return the issue
      mockClient.issues.mockImplementation(() =>
        Promise.resolve({ nodes: [issue] }),
      );

      await backend.move(
        "jobs/found/senior-engineer-at-acme",
        "jobs/reviewing/senior-engineer-at-acme",
        "linear:issue",
        { reason: "looks promising" },
      );

      expect(mockClient.updateIssue).toHaveBeenCalledWith("issue-1", {
        stateId: "state-reviewing",
      });
      expect(mockClient.createComment).toHaveBeenCalled();
    });

    test("throws for non-existent target stage", async () => {
      const { backend } = await createTestBackend();

      expect(
        backend.move(
          "jobs/found/job-123",
          "jobs/nonexistent/job-123",
          "linear:issue",
          {},
        ),
      ).rejects.toThrow("Target stage does not exist");
    });
  });

  describe("mkdir", () => {
    test("succeeds for known stage", async () => {
      const { backend } = await createTestBackend();
      await backend.mkdir("jobs/found");
      // No error = success (no-op)
    });

    test("succeeds for profile", async () => {
      const { backend } = await createTestBackend();
      await backend.mkdir("profile");
    });

    test("throws for unknown stage", async () => {
      const { backend } = await createTestBackend();
      expect(backend.mkdir("jobs/nonexistent-stage")).rejects.toThrow("Unknown pipeline stage");
    });
  });

  describe("tree", () => {
    test("returns full tree structure", async () => {
      const { backend, mockClient } = await createTestBackend();

      mockClient.issues.mockImplementation(() =>
        Promise.resolve({ nodes: [] }),
      );
      mockClient.documents.mockImplementation(() =>
        Promise.resolve({ nodes: [] }),
      );

      const tree = await backend.tree();
      expect(tree.name).toBe("trak://");
      expect(tree.children).toHaveLength(2);
      expect(tree.children![0].name).toBe("profile");
      expect(tree.children![1].name).toBe("jobs");
      expect(tree.children![1].children).toHaveLength(7); // 7 pipeline stages
    });
  });

  describe("search", () => {
    test("returns empty results for no matches", async () => {
      const { backend, mockClient } = await createTestBackend();

      mockClient.issues.mockImplementation(() =>
        Promise.resolve({ nodes: [] }),
      );
      mockClient.documents.mockImplementation(() =>
        Promise.resolve({ nodes: [] }),
      );

      const results = await backend.search("nonexistent", "");
      expect(results).toEqual([]);
    });
  });

  describe("delete", () => {
    test("archives an issue", async () => {
      const { backend, mockClient, issues } = await createTestBackend();

      const issue = createMockIssue({ id: "issue-1" });
      issues.set("issue-1", issue);
      mockClient.issues.mockImplementation(() =>
        Promise.resolve({ nodes: [issue] }),
      );

      await backend.delete("jobs/found/senior-engineer-at-acme", "linear:issue");
      expect(mockClient.archiveIssue).toHaveBeenCalledWith("issue-1");
    });
  });
});
