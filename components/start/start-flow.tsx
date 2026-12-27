"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { AppPage } from "@/components/site/app-page"
import { useFocusTitle } from "@/components/vault/use-focus-title"
import { heldLink } from "@/lib/client/link"
import { useTypedText } from "@/lib/client/typed-text"
import { useVault } from "@/lib/client/use-vault"
import { nameNeedsConfirm } from "@/lib/vault/usable"
import { Choose, type Way } from "./choose"
import { GitHubStep } from "./github-step"
import { HandStep } from "./hand-step"
import { ResumeStep } from "./resume-step"
import { Saved, type Outcome } from "./saved"

/** One task per screen. The screen is in the address, so the back button of the phone works. */
export function StartFlow() {
  const router = useRouter()
  const way = useSearchParams().get("with")
  const { state, session } = useVault()
  const vault = state.status === "open" ? state.vault : null
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [resume, setResume] = useTypedText("start.resume")
  useFocusTitle(way ?? "choose")

  const show = (next: Way | null) => window.history.pushState(null, "", next ? `/start?with=${next}` : "/start")
  const back = () => show(null)
  function saved(result: Outcome) {
    const nothingToSay = !heldLink() && result.changed && result.leftOut === 0
    if (nothingToSay) return router.push(result.toReview > 0 ? "/vault/review" : "/vault")
    setOutcome(result)
    // Going back must not land on a form that was already sent.
    window.history.replaceState(null, "", "/start?with=saved")
  }

  switch (way) {
    case "github":
      return <GitHubStep session={session} onBack={back} onSaved={saved} />
    case "resume":
      return <ResumeStep session={session} text={resume} onText={setResume} onBack={back} onByHand={() => show("hand")} onSaved={saved} />
    case "hand":
      return <HandStep session={session} needsName={!vault || nameNeedsConfirm(vault)} onBack={back} onSaved={saved} />
    case "saved":
      return <Saved outcome={outcome} />
    default:
      return (
        <AppPage title={vault ? "Add to your work" : "What do you have?"} intro={vault ? undefined : "One of these is enough to start. You can add the others later."}>
          <Choose vault={vault} onChoose={show} />
        </AppPage>
      )
  }
}
