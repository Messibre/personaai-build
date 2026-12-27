"use client"

import { useState, type FormEvent } from "react"
import { FailureNotice } from "@/components/vault/failure-notice"
import { Field } from "@/components/vault/field"
import { useFocusTitle } from "@/components/vault/use-focus-title"
import { AppPage } from "@/components/site/app-page"
import { Button } from "@/components/ui/button"
import { addBundle, githubName, listRepos, MAX_IMPORT_REPOS, readRepos, saveWork, type RepoList } from "@/lib/client/import"
import type { ImportBundle } from "@/lib/ingest/merge"
import type { VaultSession } from "@/lib/client/vault-session"
import { BackButton } from "./back-button"
import { plural } from "@/components/vault/plural"
import { RepoPicker } from "./repo-picker"
import type { Outcome } from "./saved"
import { useTask } from "./use-task"
import { Working } from "./working"

interface GitHubStepProps {
  session: VaultSession
  onBack: () => void
  onSaved: (outcome: Outcome) => void
}

export function GitHubStep({ session, onBack, onSaved }: GitHubStepProps) {
  const task = useTask()
  const [typed, setTyped] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const [list, setList] = useState<RepoList | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  /** Read from GitHub, but not saved yet, so a failed save does not read it all again. */
  const [found, setFound] = useState<{ names: string; bundle: ImportBundle } | null>(null)
  useFocusTitle(list ? "pick" : "name")

  function find(event: FormEvent) {
    event.preventDefault()
    const username = githubName(typed)
    setProblem(username ? null : "This is not a GitHub username. It has only letters, numbers and dashes.")
    if (!username) return
    void task.run(async (say, signal) => {
      say(`Looking for the public repositories of ${username}…`)
      setList(await listRepos(username, signal))
      setChosen([])
    })
  }

  function add() {
    if (!list) return
    const names = chosen.join("/")
    void task.run(async (say, signal) => {
      let bundle = found?.names === names ? found.bundle : null
      if (!bundle) {
        say(`Reading ${plural(chosen.length, "repository", "repositories")} from GitHub…`)
        bundle = await readRepos(list.profile.username, chosen, signal)
        setFound({ names, bundle })
      }
      say("Saving…")
      onSaved({ ...(await saveWork(session, addBundle(bundle))), leftOut: 0 })
    })
  }

  if (!list) {
    return (
      <AppPage title="Which GitHub account?" intro="We read only what everybody can see there.">
        {task.doing ? (
          <Working doing={task.doing} slow={task.slow} onStop={task.stop} />
        ) : (
          <form onSubmit={find} className="flex flex-col gap-5">
            {task.failure && <FailureNotice failure={task.failure} title={task.failure.code === "not_found" ? "No account with this name" : task.failure.code === "rate_limited" ? "GitHub is busy" : undefined} />}
            <Field label="GitHub username" value={typed} onText={setTyped} problem={problem} autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={!typed.trim()}>
                Show the repositories
              </Button>
              <BackButton onBack={onBack} />
            </div>
          </form>
        )}
      </AppPage>
    )
  }

  return (
    <AppPage title="Which ones show your work?" intro={`Public repositories of ${list.profile.name ?? list.profile.username}. Choose up to ${MAX_IMPORT_REPOS} now. You can add more later.`}>
      {task.failure && <FailureNotice failure={task.failure} title={task.failure.code === "rate_limited" ? "GitHub is busy" : undefined} />}
      {task.doing ? (
        <Working doing={task.doing} slow={task.slow} onStop={task.stop} />
      ) : (
        <RepoPicker repos={list.repos} chosen={chosen} onChange={setChosen} onAdd={add} onBack={() => setList(null)} />
      )}
    </AppPage>
  )
}
