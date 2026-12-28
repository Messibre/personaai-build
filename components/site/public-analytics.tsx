"use client"

import { Analytics } from "@vercel/analytics/next"
import { usePathname } from "next/navigation"
import { isPublicPath, publicUrlOnly } from "@/lib/site/paths"

/** Counts visits to public pages only. Private pages are never loaded into analytics, and links carry nothing extra. */
export function PublicAnalytics() {
  if (!isPublicPath(usePathname())) return null
  return (
    <Analytics
      beforeSend={(event) => {
        const url = publicUrlOnly(event.url)
        return url === null ? null : { ...event, url }
      }}
    />
  )
}
