import type { SkillTemplate } from "../types.js";

export function getTrakSkillTemplate(): SkillTemplate {
  return {
    name: "trak",
    description:
      "Job hunting CLI - filesystem-style interface to track opportunities across Linear/Jira/Notion",
    metadata: { author: "trak", version: "1.1" },
    instructions: `You have access to the \`trak\` CLI — a filesystem-style interface to PM backends for managing job opportunities. Everything is a path.

## Quick Reference

\`\`\`bash
# Navigate
trak tree                                    # Full board
trak tree jobs/found                         # Single stage

# Read
trak read profile/resume                     # Profile data
trak read jobs/found/stripe-senior-backend-engineer # Job data (returns JSON)
trak stat jobs/found/stripe-senior-backend-engineer # Metadata (dates, status, tags, move reason)

# Write — job data goes on the issue path, sub-docs go one level deeper
echo '<json>' | trak write jobs/found/stripe-senior-backend-engineer           # Job data
echo 'notes' | trak write jobs/found/stripe-senior-backend-engineer/research   # Comment (quick notes)
trak write jobs/found/stripe-senior-backend-engineer/notes --data "Called recruiter"
echo 'more' | trak write jobs/found/stripe-senior-backend-engineer/notes --append

# Docs — longer-form documents stored as Linear documents (not comments)
echo '<markdown>' | trak write jobs/found/stripe-senior-backend-engineer/docs/cover-letter
trak read jobs/found/stripe-senior-backend-engineer/docs/cover-letter
trak ls jobs/found/stripe-senior-backend-engineer/docs

# Move
trak mv jobs/found/stripe-senior-backend-engineer jobs/applied/
trak mv jobs/applied/stripe-senior-backend-engineer jobs/did-not-fit/ --reason "no remote"

# Search
trak grep "python" jobs/                     # All jobs (cache-served when warm)
trak grep "stripe" jobs/found/               # Within a stage
trak grep "python" jobs/ --refresh           # Force live search + re-warm cache
trak grep "python" jobs/ --strict            # Fail if only a stale cache entry would be served

# Cache control
trak tree --refresh                          # Force live tree fetch + re-warm cache
trak cache status                            # List cached scopes with freshness
trak cache clear                             # Drop all cache entries
trak cache refresh jobs/found                # Re-warm a specific scope

# Remove
trak rm jobs/found/stripe-senior-backend-engineer

# Setup
trak init                                    # Interactive setup wizard
\`\`\`

## Path Model

\`\`\`
trak://
├── profile/
│   ├── resume       # Parsed resume (markdown)
│   ├── criteria     # Job search preferences (markdown)
│   ├── github       # GitHub tech profile (markdown, optional)
│   └── notes        # Agent observations about the user (markdown)
└── jobs/
    ├── found/       # Newly discovered
    ├── reviewing/   # Under consideration
    ├── applied/     # Application submitted
    ├── interview/   # In interview process
    ├── offer/       # Offer received
    ├── did-not-fit/ # User rejected (has reason)
    └── rejected/    # Company rejected
\`\`\`

**Profile documents** live at \`profile/<name>\` — these are **markdown** (human-readable, render in Linear).

**Issues** live at \`jobs/<stage>/<slug>\` — job data (title, company, url, salary, description, tags) stored as JSON.

**Sub-documents (comments)** live at \`jobs/<stage>/<slug>/<name>\` — quick freeform text stored as issue comments (notes, research, timeline, etc.).

**Issue documents** live at \`jobs/<stage>/<slug>/docs/<name>\` — longer-form content stored as Linear documents, linked to the issue (cover-letter, prep, analysis, etc.).

## Slug Convention

Path slugs combine **company + title**, slugified: lowercase, non-alphanumeric chars replaced with \`-\`, trimmed.

| Company + Title | Slug |
|----------------|------|
| Stripe — Senior Backend Engineer | \`stripe-stripe-senior-backend-engineer\` |
| OpenAI — ML Engineer - NLP Team | \`openai-ml-engineer-nlp-team\` |
| Vercel — Staff SRE (Platform) | \`vercel-staff-sre-platform\` |

Format: \`<company>-<title>\` slugified. This makes jobs easy to identify in \`tree\` output and avoids collisions when multiple companies have the same role title.

Use the same slug for write, read, move, stat, and grep. Trak maintains an internal mapping so lookups are instant.

## Job Data Schema

Write as JSON to the issue path:

\`\`\`json
{
  "title": "Senior Backend Engineer",
  "company": "Stripe",
  "url": "https://stripe.com/jobs/123",
  "location": "Remote / SF",
  "salary": "$180k-$220k",
  "description": "FULL job description text — never summarize",
  "source": "stripe.com/jobs",
  "tags": ["python", "distributed-systems", "fintech"],
  "added": "2026-04-06",
  "reason": ""
}
\`\`\`

Required: \`title\`, \`company\`. All other fields are optional but strongly recommended.

The \`reason\` field is populated when moving to \`did-not-fit\` via \`--reason\`.

## Pipeline Flow

\`\`\`
Found → Reviewing → Applied → Interview → Offer
  ↘ Did Not Fit (--reason required)
                    ↘ Rejected
\`\`\`

Always use \`--reason\` when moving to \`did-not-fit\`:
\`\`\`bash
trak mv jobs/reviewing/slug jobs/did-not-fit/ --reason "requires 10+ years"
\`\`\`

## Onboarding

First-time setup:

1. Run \`trak init\` — configures backend, creates workflow states, scaffolds profile documents
2. Parse user's resume → \`echo '<markdown>' | trak write profile/resume\`
3. (Optional) Analyze GitHub → \`echo '<markdown>' | trak write profile/github\`
4. Build search criteria via conversation → \`echo '<markdown>' | trak write profile/criteria\`
5. Verify: \`trak tree\` should show full structure with profile docs

## Comments vs Documents

Use **comments** (\`jobs/<stage>/<slug>/<name>\`) for quick, short-form content:
- \`notes\` — call logs, quick observations
- \`research\` — company research snippets
- \`timeline\` — key dates

Use **documents** (\`jobs/<stage>/<slug>/docs/<name>\`) for longer-form, standalone content:
- \`cover-letter\` — tailored cover letters
- \`prep\` — interview prep notes
- \`analysis\` — detailed role analysis

Documents are stored as Linear documents (not comments) and linked to the issue via a reference comment.

## Search Workflow

1. \`trak tree\` — understand current pipeline
2. \`trak read profile/resume\` + \`trak read profile/criteria\` — know what to search for
3. \`trak grep "<company>" jobs/\` — check for duplicates before adding
4. Write new jobs: \`echo '<json>' | trak write jobs/found/<slug>\`
5. Add research: \`echo '<text>' | trak write jobs/found/<slug>/research\`
6. Add cover letter: \`echo '<markdown>' | trak write jobs/found/<slug>/docs/cover-letter\`

## Cache & Freshness

\`trak grep\` is served from a local cache populated by \`trak tree\`. After a tree call, subsequent greps over the same scope are local and near-instant. Cache entries have a TTL (15 minutes by default). When mutating commands (\`write\`, \`mv\`, \`rm\`, \`mkdir\`) succeed, overlapping cache entries are invalidated automatically.

When freshness matters:

- \`trak grep "..." --refresh\` — force a live backend search and re-warm the cache
- \`trak grep "..." --strict\` — fail with a non-zero exit if only a stale entry would be used
- \`trak tree --refresh\` — force a live tree fetch (use when you suspect drift)
- \`trak cache status\` — show what's cached, ages, and whether entries are stale

JSON output of \`grep\` is wrapped in \`{ results, stale }\` — agents using JSON should branch on \`stale\`.

## Key Rules

- **Never summarize job descriptions** — always store full text
- **Always check duplicates** before adding (\`trak grep\` or \`trak tree\`)
- **Read before write** — understand current state before modifying
- **Use \`--reason\`** when moving to did-not-fit — reasons drive search improvement
- **Learn from rejections** — \`trak stat jobs/did-not-fit/<slug>\` shows why jobs were rejected`,
  };
}
