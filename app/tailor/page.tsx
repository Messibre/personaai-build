import { redirect } from "next/navigation"

/** The old address. proxy.ts moves it too, together with old links that carry an id. */
export default function TailorPage() {
  redirect("/jobs/new")
}
