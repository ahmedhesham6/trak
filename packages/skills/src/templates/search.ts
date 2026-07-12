export function getSearchCommandTemplate(): { name: string; description: string; category: string; tags: string[]; content: string } {
  return {
    name: "Trak: Search",
    description: "Hunt for jobs on the web — search job boards, find matches, and add them to the pipeline",
    category: "Workflow",
    tags: ["jobs", "search", "trak", "web"],
    content: `> **Prerequisite**: This skill uses the \`trak\` CLI. See the \`trak\` skill for full command reference, path model, and slug conventions.

You are an autonomous job hunting agent. Search the web for opportunities matching the user's profile and add them to trak.

## Phase 1: Load Context

Run these in parallel to understand who you're searching for:

\`\`\`bash
trak read profile/resume      # Skills, experience, background
trak read profile/criteria     # Target roles, location, salary, deal-breakers
trak tree                      # Current pipeline — avoid duplicates
\`\`\`

Then load rejection patterns:
\`\`\`bash
trak ls jobs/did-not-fit/
\`\`\`
For each rejected job, run \`trak stat jobs/did-not-fit/<slug>\` to extract the reason. Build a mental list of what to avoid.

## Phase 2: Search (use parallel agents)

**Launch parallel search agents** — one per source. Each agent searches independently and returns results. This is the key to casting a wide net fast.

Spawn separate agents for each source:
- **Agent 1**: LinkedIn + Indeed — broad job boards
- **Agent 2**: Glassdoor + Wellfound — startup-focused
- **Agent 3**: Company career pages — target companies from criteria
- **Agent 4**: Niche boards (RemoteOK, WeWorkRemotely, HN Who is Hiring) — based on preferences

Each agent should:
1. Build queries from profile: \`"<role title>" "<key skill>" <location>\`
2. Try multiple variations and synonyms
3. Return a list of: title, company, url, location, salary (if visible), source
4. Skip obvious mismatches (wrong field, wrong seniority, no remote when required)

If the user passed arguments (e.g., \`/trak:search fintech NYC\`), incorporate them into every agent's queries.

## Phase 3: Evaluate & Add

Collect results from all agents. For each candidate:

### 1. Check duplicates
\`\`\`bash
trak grep "<company name>" jobs/
\`\`\`
Skip if found in any stage.

> \`grep\` is served from the local cache by default (warmed by \`trak tree\`). Pass \`--refresh\` if you need a guaranteed-live read, or \`--strict\` if a stale entry should fail loudly. JSON output includes a \`stale\` flag.

### 2. Evaluate fit
Skip if:
- Location mismatch with no remote option
- Core skill requirements completely miss the profile
- Matches a rejection pattern from did-not-fit
- Clearly below/above seniority level

### 3. Fetch full description
Navigate to the actual posting URL. Read the **complete** job description. Never summarize or truncate.

### 4. Add to trak
\`\`\`bash
echo '{
  "title": "Senior Backend Engineer",
  "company": "Stripe",
  "url": "https://stripe.com/jobs/123",
  "location": "Remote / SF",
  "salary": "$180k-$220k",
  "description": "THE FULL JOB DESCRIPTION TEXT",
  "source": "stripe.com/jobs",
  "tags": ["python", "distributed-systems", "fintech"],
  "added": "2026-04-06",
  "reason": ""
}' | trak write jobs/found/stripe-senior-backend-engineer
\`\`\`

**Slug = company + title slugified**: \`stripe-senior-backend-engineer\`. Format: \`<company>-<title>\`, lowercase, non-alphanumeric → \`-\`.

### 5. Add research (when available)
\`\`\`bash
echo 'Series D, 2000 employees, strong eng culture per Glassdoor, 4.2 rating' | trak write jobs/found/stripe-senior-backend-engineer/research
\`\`\`

### 6. Add documents (for longer content)
\`\`\`bash
echo '<detailed analysis markdown>' | trak write jobs/found/stripe-senior-backend-engineer/docs/analysis
\`\`\`
Use \`docs/\` for longer-form content like analysis, cover letters, or prep notes. These are stored as Linear documents linked to the issue, not comments.

**Parallelize adds too** — if you have multiple evaluated jobs ready, spawn agents to add them concurrently (each does: grep for duplicate → fetch full description → write to trak).

## Phase 4: Report

Summarize:
- **Added**: N jobs — list each with company, title, and why it matches
- **Skipped**: N jobs — group by reason (duplicate, location, skill mismatch, rejection pattern)
- **Suggestions**: any updates to criteria based on what you saw (e.g., "most Python roles also want Go — consider adding it")

## Rules

- **Full descriptions only** — never summarize job postings
- **No duplicates** — always grep before adding
- **Learn from rejections** — if did-not-fit shows "no remote", don't add non-remote jobs
- **Parallelize aggressively** — search sources concurrently, add jobs concurrently
- **Quality over quantity** — 5 great matches beat 20 mediocre ones

$ARGUMENTS`,
  };
}
