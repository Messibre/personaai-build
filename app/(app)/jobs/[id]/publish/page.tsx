import type { Metadata } from "next"
import { PublishReview } from "@/components/pages/publish-review"

export const metadata: Metadata = { title: "Put the page online" }

export default async function PublishPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PublishReview key={id} applicationId={id} />
}
