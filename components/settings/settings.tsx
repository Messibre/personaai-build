"use client"

import Link from "next/link"
import { useTheme } from "next-themes"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { AppPage } from "@/components/site/app-page"
import { OpenVault } from "@/components/site/open-vault"
import { FailureNotice } from "@/components/vault/failure-notice"
import { useFocusTitle } from "@/components/vault/use-focus-title"
import { Button } from "@/components/ui/button"
import { downloadFile, holdLink } from "@/lib/client/link"
import { asFailure, request, send, type RequestFailure } from "@/lib/client/request"
import { forgetTypedText } from "@/lib/client/typed-text"
import { useHeldLink } from "@/lib/client/use-held-link"
import { useVault } from "@/lib/client/use-vault"
import type { LinkInfo, VaultSession } from "@/lib/client/vault-session"
import { ContactForm } from "./contact-form"
import { DeletedSummary, DeleteWork, type DeletedPage } from "./delete-work"
import { LinkSection } from "./link-section"

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5 border-t pt-7">
      <h2 id={id} className="scroll-mt-6 text-2xl">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Look() {
  const { resolvedTheme, setTheme } = useTheme()
  const [ready, setReady] = useState(false)
  // The server does not know the choice, so it is shown after the first render.
  useEffect(() => setReady(true), [])
  return (
    <fieldset className="flex flex-wrap gap-x-8">
      <legend className="sr-only">Light or dark</legend>
      {(["light", "dark"] as const).map((theme) => (
        <label key={theme} className="flex min-h-11 items-center gap-3">
          <input type="radio" name="theme" checked={ready && resolvedTheme === theme} onChange={() => setTheme(theme)} className="size-5 accent-primary" />
          {theme === "light" ? "Light" : "Dark"}
        </label>
      ))}
    </fieldset>
  )
}

function Download() {
  const [working, setWorking] = useState(false)
  const [done, setDone] = useState(false)
  const [failure, setFailure] = useState<RequestFailure | null>(null)

  async function download() {
    setWorking(true)
    setDone(false)
    setFailure(null)
    try {
      downloadFile("my-work.json", await (await send("/api/vault/export")).blob())
      setDone(true)
    } catch (error) {
      setFailure(asFailure(error))
    } finally {
      setWorking(false)
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <p>One file with your facts, your jobs and your pages. Your private link is not in it.</p>
      {failure && <FailureNotice failure={failure} />}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" variant="outline" disabled={working} onClick={() => void download()}>
          {working ? "Collecting…" : "Download my data"}
        </Button>
        <p role="status" className="text-supported">
          {done ? "Downloaded as my-work.json." : ""}
        </p>
      </div>
    </div>
  )
}

function Lock({ link, unsaved, session }: { link: LinkInfo; unsaved: boolean; session: VaultSession }) {
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [failure, setFailure] = useState<RequestFailure | null>(null)
  const risky = unsaved || (!link.savedAt && !link.legacy)

  async function lock() {
    setWorking(true)
    setFailure(null)
    try {
      await request("/api/session", { method: "DELETE" })
      forgetTypedText()
      holdLink(null)
      session.close()
    } catch (error) {
      setFailure(asFailure(error))
      setWorking(false)
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <p>Use this on a computer that other people use too. Your work stays saved. You need your private link to open it again.</p>
      {failure && <FailureNotice failure={failure} title="This device is not locked yet" />}
      {asking ? (
        <div className="flex flex-col gap-4 border-s-2 border-caution ps-4">
          <p>
            {unsaved
              ? "Your last change is not saved yet. If you lock now, it is lost."
              : "You have not checked that you saved your private link. Without it, nobody can open your work again. We cannot either."}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" autoFocus onClick={() => setAsking(false)}>
              Do not lock yet
            </Button>
            <Button type="button" variant="outline" disabled={working} onClick={() => void lock()}>
              Lock anyway
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" className="self-start" disabled={working} onClick={() => (risky ? setAsking(true) : void lock())}>
          {working ? "Locking…" : "Lock on this device"}
        </Button>
      )}
    </div>
  )
}

export function Settings() {
  const { state } = useVault()
  const [deleted, setDeleted] = useState<DeletedPage[] | null>(null)
  const [deleting, setDeleting] = useState(false)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const held = useHeldLink(state.status === "open" ? state.vault.id : undefined)
  useFocusTitle(deleted ? "deleted" : state.status === "locked" ? "locked" : "settings")

  const open = state.status === "open"
  // The sections appear after the browser looked for the one in the address.
  useEffect(() => {
    if (open && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [open])

  if (deleted) {
    return (
      <AppPage title="Your work is deleted" intro={deleted.some((page) => !page.removed) ? "One thing is left for you to look at, below." : "Nothing of it is left here. Thank you for trying PersonaAI."}>
        <DeletedSummary pages={deleted} />
        <Button asChild variant="outline" className="self-start">
          <Link href="/">Go to the start page</Link>
        </Button>
      </AppPage>
    )
  }
  return (
    <AppPage title="Settings">
      <OpenVault>
        {({ vault, link, failure, saving }, session) => (
          <div className="flex flex-col gap-10">
            <Section id="link" title="Private link">
              <LinkSection vaultId={vault.id} link={link} session={session} />
            </Section>
            <Section id="details" title="Name and contact">
              <ContactForm vault={vault} session={session} />
            </Section>
            <Section id="look" title="Light or dark">
              <Look />
            </Section>
            <Section id="lock" title="Lock">
              <Lock link={held ? { ...link, savedAt: undefined } : link} unsaved={Boolean(failure) || saving} session={session} />
            </Section>
            <Section id="download" title="Your data">
              <Download />
            </Section>
            <Section id="delete" title="Delete everything">
              {deleting ? (
                <DeleteWork
                  onCancel={() => {
                    setDeleting(false)
                    setTimeout(() => deleteButton.current?.focus())
                  }}
                  onDeleted={(pages) => {
                    setDeleted(pages)
                    forgetTypedText()
                    holdLink(null)
                    session.close()
                  }}
                />
              ) : (
                <>
                  <p>Deletes your facts, your jobs and your private link for good. You choose what happens to your public pages.</p>
                  <Button ref={deleteButton} type="button" variant="outline" className="self-start text-destructive" onClick={() => setDeleting(true)}>
                    Delete my work…
                  </Button>
                </>
              )}
            </Section>
          </div>
        )}
      </OpenVault>
    </AppPage>
  )
}
