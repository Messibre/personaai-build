import type { Metadata } from "next"
import { JobResult } from "@/components/jobs/job-result"

export const metadata: Metadata = { title: "Job" }

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <JobResult key={id} id={id} />
}
