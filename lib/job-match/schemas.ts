import { z } from "zod"

export const jobMatchInputSchema = z.object({
  jobText: z.string().trim().max(15000, "The job description is too long. Use at most 15,000 characters.").optional(),
  jobUrl: z.string().trim().max(2048, "The job URL is too long.").optional(),
  githubUsername: z.string().trim().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, "Enter a GitHub username, such as octocat."),
  resumeText: z.string().trim().max(30000, "The resume is too long. Use at most 30,000 characters.").optional(),
  refresh: z.boolean().optional(),
}).refine((value) => Boolean(value.jobText || value.jobUrl), { message: "Paste a job description or provide a job URL." })
