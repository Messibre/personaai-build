"use client"

import { useRef, useState, type FormEvent, type ReactNode } from "react"
import { REASONS } from "@/components/public/report-form"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { dateText } from "@/lib/client/jobs"
import { PAGE_LABEL } from "@/lib/client/pages"
import { AdminFailure, adminGet, adminSend, failureText, type AdminPage, type AdminPages, type AdminReport, type Metrics, type PersonRow } from "./admin-request"
import { AdminTable } from "./admin-table"

type Part<T> = { data: T } | { problem: string }
interface Everything {
  metrics: Part<Metrics>
  pages: Part<AdminPages>
  reports: Part<AdminReport[]>
}

/** One part that fails must not hide the other two. A wrong token fails everything, so it is passed on. */
async function part<T>(work: Promise<T>): Promise<Part<T>> {
  try {
    return { data: await work }
  } catch (error) {
    if (error instanceof AdminFailure && ["admin_token", "admin_off", "offline"].includes(error.code)) throw error
    return { problem: failureText(error) }
  }
}

async function loadAll(token: string): Promise<Everything> {
  // The first one alone proves the token, so a wrong one counts as one wrong try, not three.
  const pages = await part(adminGet<AdminPages>(token, "pages"))
  const [metrics, reports] = await Promise.all([part(adminGet<Metrics>(token, "metrics")), part(adminGet<{ reports: AdminReport[] }>(token, "reports").then((answer) => answer.reports))])
  return { metrics, pages, reports }
}

/** The token lives only in the memory of this page: never in storage, never in the address. */
export function AdminPanel() {
  const field = useRef<HTMLInputElement>(null)
  const [token, setToken] = useState<string | null>(null)
  const [all, setAll] = useState<Everything | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function open(given: string) {
    setBusy(true)
    setProblem(null)
    try {
      setAll(await loadAll(given))
      setToken(given)
    } catch (error) {
      setProblem(failureText(error))
      field.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const given = field.current?.value.trim()
    if (given && !busy) void open(given)
  }

  function close() {
    setToken(null)
    setAll(null)
  }

  if (!token || !all) {
    return (
      <form onSubmit={submit} className="flex max-w-md flex-col gap-3">
        <label htmlFor="admin-token" className="font-semibold">
          Admin token
        </label>
        <Input ref={field} id="admin-token" type="password" autoComplete="off" required aria-describedby="admin-token-help" />
        <p id="admin-token-help" className="text-muted-foreground">
          You type it on each visit. It is not stored in this browser.
        </p>
        {problem && (
          <Notice tone="problem" live title="Not opened">
            {problem}
          </Notice>
        )}
        <Button type="submit" className="self-start" aria-disabled={busy}>
          {busy ? "Opening…" : "Open"}
        </Button>
      </form>
    )
  }
  return (
    <div className="flex flex-col gap-14">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" aria-disabled={busy} onClick={() => !busy && void open(token)}>
          {busy ? "Loading…" : "Load again"}
        </Button>
        <Button type="button" variant="ghost" onClick={close}>
          Close
        </Button>
      </div>
      {problem && (
        <Notice tone="problem" live title="Not loaded again">
          {problem}
        </Notice>
      )}
      <Section title="Reports" part={all.reports}>
        {(reports) => <Reports reports={reports} />}
      </Section>
      <Section title="Published pages" part={all.pages}>
        {(pages) => <Pages answer={pages} token={token} onChange={(next) => setAll({ ...all, pages: { data: next } })} />}
      </Section>
      <Section title="Do people come back?" part={all.metrics}>
        {(metrics) => <People metrics={metrics} token={token} />}
      </Section>
    </div>
  )
}

function Section<T>({ title, part, children }: { title: string; part: Part<T>; children: (data: T) => ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-5">
      <h2 className="text-2xl">{title}</h2>
      {"data" in part ? (
        children(part.data)
      ) : (
        <Notice tone="problem" title="This part could not be loaded">
          {part.problem}
        </Notice>
      )}
    </section>
  )
}

function Reports({ reports }: { reports: readonly AdminReport[] }) {
  if (reports.length === 0) return <p className="text-muted-foreground">Nobody reported a page. Reports are kept for 180 days.</p>
  const reasons = new Map<string, string>(REASONS)
  return (
    <AdminTable<AdminReport>
      caption="Reports from visitors, newest first"
      rows={reports}
      rowKey={(report) => report.id}
      columns={[
        { title: "Date", cell: (report) => dateText(report.createdAt) },
        { title: "Page", cell: (report) => report.page },
        { title: "Reason", cell: (report) => reasons.get(report.reason) ?? report.reason },
        { title: "Details", cell: (report) => report.details ?? "None" },
        { title: "Known page", cell: (report) => (report.pageId ? "Yes, in the list below" : "No") },
      ]}
    />
  )
}

interface PagesProps {
  answer: AdminPages
  token: string
  onChange: (answer: AdminPages) => void
}

function Pages({ answer, token, onChange }: PagesProps) {
  const { publishing, pages } = answer
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [said, setSaid] = useState("")
  const address = useRef<HTMLInputElement>(null)

  async function act(body: { action: "pause" | "resume" } | { action: "take_down" | "allow"; page: string }, done: string) {
    if (busy) return
    setBusy(true)
    setProblem(null)
    setSaid("")
    let refused: string | null = null
    try {
      await adminSend(token, "pages", body)
      setSaid(done)
    } catch (error) {
      refused = failureText(error)
    }
    try {
      // The list says what is true now, after a refusal too.
      onChange(await adminGet<AdminPages>(token, "pages"))
    } catch (error) {
      refused ??= `It was done, but the list could not be loaded again. ${failureText(error)}`
    }
    setProblem(refused)
    setBusy(false)
  }

  function takeDownAddress(event: FormEvent) {
    event.preventDefault()
    const page = address.current?.value.trim()
    if (page) void act({ action: "take_down", page }, "Taken down. The address is empty now.")
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <p>
          {!publishing.allowed
            ? "Publishing is switched off in the settings of this deployment."
            : publishing.paused
              ? "Publishing is paused. Nobody can put a page online. Pages that are online stay online."
              : "People can put pages online."}
        </p>
        <Button
          type="button"
          variant="outline"
          aria-disabled={busy}
          onClick={() => void act({ action: publishing.paused ? "resume" : "pause" }, publishing.paused ? "Publishing is on again." : "Publishing is paused.")}
        >
          {publishing.paused ? "Turn publishing on again" : "Pause publishing"}
        </Button>
      </div>
      {problem && (
        <Notice tone="problem" live title="That did not work">
          {problem}
        </Notice>
      )}
      <p role="status" className="text-supported empty:hidden">
        {busy ? "Working…" : said}
      </p>
      {pages.length === 0 ? (
        <p className="text-muted-foreground">No pages yet.</p>
      ) : (
        <AdminTable<AdminPage>
          caption="Every page made with this site, newest first"
          rows={pages}
          rowKey={(page) => page.id}
          columns={[
            {
              title: "Page",
              cell: (page) => (
                <>
                  {page.jobTitle || "No title"}
                  {page.url && (
                    <a href={page.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-primary underline underline-offset-4">
                      {page.url.replace("https://", "")}
                    </a>
                  )}
                </>
              ),
            },
            {
              title: "State",
              cell: (page) => (
                <>
                  {PAGE_LABEL[page.status]}
                  {page.stillOnline && <span className="block text-destructive">May still be online. Delete the project {page.projectName} in Vercel.</span>}
                  {page.vaultDeleted && <span className="block text-sm text-muted-foreground">Its owner deleted their work.</span>}
                </>
              ),
            },
            { title: "Search", cell: (page) => (page.indexable ? "Can be listed" : "Asked to leave it out") },
            { title: "Changed", cell: (page) => dateText(page.updatedAt) },
            {
              title: "Action",
              cell: (page) => (
                <PageAction
                  page={page}
                  busy={busy}
                  onTakeDown={() => act({ action: "take_down", page: page.id }, "Taken down. The address is empty now.")}
                  onAllow={() => act({ action: "allow", page: page.id }, "This person can publish again. The page that was taken down stays down.")}
                />
              ),
            },
          ]}
        />
      )}
      <form onSubmit={takeDownAddress} className="flex max-w-xl flex-col gap-2">
        <label htmlFor="admin-address" className="font-semibold">
          Take down a page by its address
        </label>
        <div className="flex flex-wrap gap-2">
          <Input ref={address} id="admin-address" required autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="admin-address-help" className="min-w-0 flex-1 basis-60" />
          <Button type="submit" variant="outline" aria-disabled={busy}>
            Take it down
          </Button>
        </div>
        <p id="admin-address-help" className="text-muted-foreground">
          For older pages that are not in the list. It happens at once, and it cannot be undone.
        </p>
      </form>
    </>
  )
}

interface PageActionProps {
  page: AdminPage
  busy: boolean
  onTakeDown: () => Promise<void>
  onAllow: () => Promise<void>
}

function PageAction({ page, busy, onTakeDown, onAllow }: PageActionProps) {
  const name = page.jobTitle || page.projectName
  const down = page.status === "removed" || (page.status === "taken_down" && !page.stillOnline)
  if (down && !page.publishingBlocked) return "None"
  return (
    <span className="flex flex-col items-start gap-2">
      {!down && <TakeDown busy={busy} name={name} onConfirm={onTakeDown} />}
      {page.publishingBlocked && (
        <>
          <span className="text-sm text-muted-foreground">This person cannot publish.</span>
          <Button type="button" variant="outline" size="sm" aria-disabled={busy} aria-label={`Allow publishing again for the person who made ${name}`} onClick={() => !busy && void onAllow()}>
            Allow publishing again
          </Button>
        </>
      )}
    </span>
  )
}

function TakeDown({ busy, name, onConfirm }: { busy: boolean; name: string; onConfirm: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <Button type="button" variant="outline" size="sm" aria-label={`Take down ${name}`} onClick={() => setAsking(true)}>
        Take down
      </Button>
    )
  }
  return (
    <span className="flex flex-col items-start gap-2">
      <span>It never comes back, and this person cannot publish anything until you allow it again.</span>
      <Button type="button" variant="outline" size="sm" autoFocus onClick={() => setAsking(false)}>
        Leave it
      </Button>
      <Button type="button" variant="destructive" size="sm" aria-disabled={busy} onClick={() => !busy && void onConfirm().then(() => setAsking(false))}>
        {busy ? "Working…" : "Take it down"}
      </Button>
    </span>
  )
}

const RETURN_LABEL: Record<PersonRow["status"], string> = { one: "No second job yet", returned: "Came back", same_sitting: "Second job in the same visit" }

function People({ metrics, token }: { metrics: Metrics; token: string }) {
  const [problem, setProblem] = useState<string | null>(null)

  async function download() {
    setProblem(null)
    try {
      const url = URL.createObjectURL(await (await adminSend(token, "metrics?format=csv")).blob())
      const link = document.createElement("a")
      link.href = url
      link.download = "return-loop.csv"
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setProblem(failureText(error))
    }
  }

  return (
    <>
      <div>
        <p className="pb-1 font-serif text-4xl">{metrics.headline}</p>
        <p className="text-pretty">people with one job came back for another posting, between one hour and 14 days later.</p>
        <p className="text-muted-foreground">
          {metrics.sameSittingSecond} did a second job in the same visit. {metrics.feedbackCount === 0 ? "Nobody said yet if the text was accurate." : `${metrics.accurateCount} of ${metrics.feedbackCount} answers said the text was accurate.`}
          {metrics.unreadableVaults > 0 && ` ${metrics.unreadableVaults} saved records could not be read.`}
        </p>
      </div>
      {metrics.perUser.length > 0 && (
        <>
          <AdminTable<PersonRow>
            caption="One row for each person, without names"
            rows={metrics.perUser}
            rowKey={(person) => person.label}
            columns={[
              { title: "Person", cell: (person) => person.label },
              { title: "Came back", cell: (person) => RETURN_LABEL[person.status] },
              { title: "Jobs", cell: (person) => person.applicationCount },
              { title: "Postings", cell: (person) => person.distinctCount },
              { title: "First", cell: (person) => dateText(person.firstAt) },
              { title: "Second", cell: (person) => (person.secondAt ? dateText(person.secondAt) : "None") },
              { title: "Accurate?", cell: (person) => person.feedback.map((item) => `${item.accurate ? "Yes" : "Not quite"}${item.note ? `: ${item.note}` : ""}`).join("; ") || "No answer" },
            ]}
          />
          <Button type="button" variant="outline" className="self-start" onClick={() => void download()}>
            Download as CSV
          </Button>
        </>
      )}
      {problem && (
        <Notice tone="problem" live title="Not downloaded">
          {problem}
        </Notice>
      )}
    </>
  )
}
