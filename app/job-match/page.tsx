import { FitCheck } from "@/components/public/fit-check/fit-check"
import { PublicPage } from "@/components/public/public-page"
import { publicMetadata } from "@/lib/seo/metadata"

export const generateMetadata = () =>
  publicMetadata({
    path: "/job-match",
    title: "Quick fit check: compare a job posting with your GitHub · PersonaAI",
    description: "Paste a job posting and a GitHub username. See which requirements your public repositories and resume show, which are close, and which are missing.",
  })

export default function JobMatchPage() {
  return (
    <PublicPage
      title="Quick fit check"
      intro="Paste a job posting and give a GitHub username. You see which requirements your public work shows, and which it does not. Nothing is saved to your work, and the report is deleted after 24 hours."
    >
      <FitCheck />
    </PublicPage>
  )
}
