"use client"

import { useEffect, useRef, useState } from "react"
import { CopyButton } from "@/components/outputs/copy-button"
import { Notice } from "@/components/site/notice"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { MAX_EDIT_CHARS } from "@/lib/applications/requests"
import type { Editing } from "@/lib/client/jobs-desk"
import { likelyOwner } from "@/lib/client/jobs-reading"
import styles from "./desk.module.css"
import { Facts, useDeskView } from "./sentence"

export function SentenceEditor({ editing }: { editing: Editing }) {
  const { desk } = useDeskView()
  const { sentence, text, factIds, saving, problem } = editing
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const area = field.current
    area?.focus()
    area?.setSelectionRange(area.value.length, area.value.length)
  }, [])
  // The answer to Save is about this text, so the user can go on typing at once.
  useEffect(() => {
    if (problem && document.activeElement === document.body) field.current?.focus()
  }, [problem])

  return (
    <div className={styles.sentence}>
      <form
        className="flex flex-col gap-3 py-2 font-sans"
        onSubmit={(event) => {
          event.preventDefault()
          void desk.saveEdit(text, factIds)
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !saving && text === sentence.text) desk.stopEdit()
        }}
      >
        <Textarea
          ref={field}
          aria-label="Change this sentence"
          value={text}
          readOnly={saving}
          maxLength={MAX_EDIT_CHARS}
          aria-invalid={problem?.kind === "unsupported"}
          aria-describedby={problem ? "edit-problem" : undefined}
          onChange={(event) => desk.typeEdit(event.target.value)}
        />
        {problem && (
          <div id="edit-problem">
            {problem.kind === "unsupported" && <Unsupported editing={editing} reason={problem.text} />}
            {problem.kind === "changed" && (
              <Notice tone="caution" live title="This job was changed in another tab">
                We loaded the newer version. What you typed is still here. Save it again if you still want it.
              </Notice>
            )}
            {problem.kind === "failed" && (
              <Notice tone="problem" live title="Not saved yet">
                {problem.text} What you typed is still here.
              </Notice>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" variant={problem?.kind === "unsupported" ? "outline" : "default"} aria-disabled={saving} disabled={text.trim() === ""}>
            {saving ? "Checking…" : "Save"}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={desk.stopEdit}>
            Cancel
          </Button>
          {text.length > MAX_EDIT_CHARS - 60 && (
            <span className="text-sm text-muted-foreground">
              {text.length} of {MAX_EDIT_CHARS} characters
            </span>
          )}
        </div>
        <p role="status" className="sr-only">
          {saving ? "Checking it against your facts" : ""}
        </p>
      </form>
      <Facts sentence={sentence} />
    </div>
  )
}

/** Nothing was saved. Three honest ways on, the one that always works first. */
function Unsupported({ editing, reason }: { editing: Editing; reason: string }) {
  const { desk, vault, owners } = useDeskView()
  const { sentence, text } = editing
  const [ownerId, setOwnerId] = useState(() => likelyOwner(sentence, owners)?.id ?? "")
  const owner = owners.find((item) => item.id === ownerId)
  const fact = sentence.facts[0]
  const kind = [...vault.projects, ...vault.experience].flatMap((item) => item.facts).find((item) => item.id === fact?.id)?.kind ?? "built"
  return (
    <Notice tone="problem" live title="Your facts do not say this, so it is not saved">
      <p>{reason} Change the words above, or:</p>
      <div className="mt-3 flex flex-col items-start gap-4">
        {fact && (
          <div>
            <Button type="button" size="sm" onClick={() => void desk.saveEdit(fact.text, [fact.id])}>
              Use the fact’s own words
            </Button>
            <p className="mt-1 font-serif">{fact.text}</p>
          </div>
        )}
        {owner && (
          <div className="flex w-full flex-col items-start gap-2">
            {owners.length > 1 && (
              <label className="flex w-full flex-col gap-1">
                <span className="text-sm">If it is true, say where it belongs</span>
                <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)} className="min-h-11 w-full max-w-sm rounded-md border border-input bg-card px-2">
                  {owners.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button type="button" size="sm" variant="outline" className="h-auto whitespace-normal text-start" onClick={() => void desk.saveEdit(text, [], { owner, kind })}>
              This is true: add it as my fact
            </Button>
          </div>
        )}
      </div>
    </Notice>
  )
}

/** The sentence is gone from the newer version. Only the typed words are left, so give them back. */
export function LostEdit({ editing }: { editing: Editing }) {
  const { desk } = useDeskView()
  return (
    <Notice tone="caution" live title="The sentence you were changing is gone">
      <p>Another tab took it out. This is what you typed:</p>
      <p className="my-2 font-serif">{editing.text}</p>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={editing.text} label="Copy it" />
        <Button type="button" variant="ghost" size="sm" onClick={desk.stopEdit}>
          Close
        </Button>
      </div>
    </Notice>
  )
}
