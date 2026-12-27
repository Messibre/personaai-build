import type { Metadata } from "next"
import { PageList } from "@/components/pages/page-list"

export const metadata: Metadata = { title: "My pages" }

export default function PagesPage() {
  return <PageList />
}
