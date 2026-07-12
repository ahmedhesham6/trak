export function getUpdateProfileCommandTemplate(): { name: string; description: string; category: string; tags: string[]; content: string } {
  return {
    name: "Trak: Update Profile",
    description: "Update the user's profile data (resume, criteria, github) in trak",
    category: "Workflow",
    tags: ["profile", "update", "trak"],
    content: `> **Prerequisite**: This skill uses the \`trak\` CLI. See the \`trak\` skill for full command reference, path model, and slug conventions.

Update the user's profile in trak. Always read before writing — never blindly overwrite.

## Profile Documents

Profile documents are stored as **markdown** — they render natively in Linear and are human-readable.

| Path | Contains |
|------|----------|
| \`profile/resume\` | Skills, experience, education, projects |
| \`profile/criteria\` | Job search preferences and deal-breakers |
| \`profile/github\` | Tech profile from GitHub repos |
| \`profile/notes\` | Agent observations about user preferences |

## Steps

1. **Read current state** — always start here:
   \`\`\`bash
   trak read profile/resume
   trak read profile/criteria
   trak read profile/github
   \`\`\`

2. **Determine what changed** from the user's request:
   - New resume provided → parse and update \`profile/resume\`
   - Changed preferences → merge into \`profile/criteria\`
   - New GitHub info → update \`profile/github\`
   - Observation about user → append to \`profile/notes\`

3. **Merge, don't replace** — if updating criteria, read the existing content, modify the relevant sections, and write back the complete document.

4. **Write the update**:
   \`\`\`bash
   echo '<markdown content>' | trak write profile/resume
   \`\`\`

5. **Verify**:
   \`\`\`bash
   trak read profile/resume
   \`\`\`

6. **Report** what changed — list the specific sections updated.

## Resume Format

Write as markdown with clear sections:

\`\`\`markdown
# Jane Doe

**Email:** jane@example.com
**Location:** San Francisco, CA

## Summary

Senior backend engineer with 8 years of experience in distributed systems and cloud infrastructure.

## Skills

Python, Go, PostgreSQL, Kubernetes, AWS, Docker, GraphQL, TypeScript

## Experience

### Senior Software Engineer — Stripe (2021–2024)
- Led payment processing team
- Reduced API latency by 40%

### Backend Engineer — Acme Corp (2018–2021)
- Built microservices architecture
- Implemented event-driven system with Kafka

## Education

### BS Computer Science — MIT (2016)
\`\`\`

## Criteria Format

Write as markdown with labeled sections:

\`\`\`markdown
## Target Roles

Senior Backend Engineer, Staff Engineer, Platform Engineer

## Skills

Python, Go, distributed systems, Kubernetes, AWS

## Location

Remote or San Francisco

## Salary

$180k–$280k USD

## Company Size

50–500 employees preferred

## Industries

Fintech, developer tools, infrastructure

## Deal-Breakers

- No remote option
- Requires security clearance
- Less than 3 weeks PTO

## Nice to Have

- 4-day work week
- Equity compensation
- Conference budget
\`\`\`

$ARGUMENTS`,
  };
}
