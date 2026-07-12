export function getAnswerCommandTemplate(): { name: string; description: string; category: string; tags: string[]; content: string } {
  return {
    name: "Trak: Answer",
    description: "Answer questions about jobs in the pipeline using trak data",
    category: "Workflow",
    tags: ["jobs", "answer", "trak"],
    content: `> **Prerequisite**: This skill uses the \`trak\` CLI. See the \`trak\` skill for full command reference, path model, and slug conventions.

Answer the user's question about their job pipeline. Always read live data — never guess.

## Steps

1. **Get the big picture**:
   \`\`\`bash
   trak tree
   \`\`\`

2. **Read what's relevant** to the question:

   | Question type | Command |
   |---|---|
   | About a specific job | \`trak read jobs/<stage>/<slug>\` |
   | Job metadata/dates | \`trak stat jobs/<stage>/<slug>\` |
   | Profile info | \`trak read profile/resume\` or \`profile/criteria\` |
   | How many in a stage | \`trak tree jobs/<stage>\` |
   | Find by keyword | \`trak grep "<keyword>" jobs/\` |
   | Sub-document (notes, research) | \`trak read jobs/<stage>/<slug>/notes\` |
   | Issue document (cover-letter, prep) | \`trak read jobs/<stage>/<slug>/docs/cover-letter\` |
   | List issue documents | \`trak ls jobs/<stage>/<slug>/docs\` |

3. **Answer with specifics** — reference actual data, not assumptions.

4. **Take action if asked** — "move this job", "add a note", "reject this":
   \`\`\`bash
   trak mv jobs/found/<slug> jobs/applied/
   trak write jobs/found/<slug>/notes --data "Recruiter call went well"
   echo '<markdown>' | trak write jobs/found/<slug>/docs/cover-letter  # Create a document
   trak mv jobs/reviewing/<slug> jobs/did-not-fit/ --reason "no remote option"
   \`\`\`

$ARGUMENTS`,
  };
}
