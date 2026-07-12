import { z } from "zod";

export const PipelineStageSchema = z.enum([
  "found",
  "reviewing",
  "applied",
  "interview",
  "offer",
  "did-not-fit",
  "rejected",
]);

export type PipelineStage = z.infer<typeof PipelineStageSchema>;

export const JobDetailsSchema = z
  .object({
    title: z.string().min(1, "title is required"),
    company: z.string().min(1, "company is required"),
    url: z.string().optional(),
    location: z.string().optional(),
    salary: z.string().optional(),
    description: z.string().optional(),
    source: z.string().optional(),
    tags: z.array(z.string()).optional(),
    added: z.string().optional(),
    reason: z.string().optional(),
  })
  .passthrough();

export type JobDetails = z.infer<typeof JobDetailsSchema>;

export type ValidationResult =
  | { success: true; data: JobDetails }
  | { success: false; error: string };

export function validateJobDetails(data: unknown): ValidationResult {
  const result = JobDetailsSchema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  const issues = result.error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "(root)";
    return `  - ${path}: ${issue.message}`;
  });
  return { success: false, error: `Validation failed:\n${issues.join("\n")}` };
}
