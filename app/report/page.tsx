import type { Metadata } from "next"
import { PublicPage } from "@/components/public/public-page"
import { ReportForm } from "@/components/public/report-form"

// Not in PUBLIC_PATHS, so the layout keeps it out of search results.
export const metadata: Metadata = {
  title: "Report a page",
  description: "Tell the owner of this site about a published page that is false, harmful or shows private details.",
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const { page } = await searchParams
  return (
    <PublicPage title="Report a page" intro="For anyone who finds a problem on a page that was published here. You do not need an account, and we do not ask who you are.">
      <ReportForm page={typeof page === "string" ? page.slice(0, 200) : ""} />
    </PublicPage>
  )
}
