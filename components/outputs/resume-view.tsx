"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Button } from "@/components/ui/button"
import type { ResumeModel } from "@/lib/outputs/resume"
import { CopyButton } from "./copy-button"
import { DownloadButton } from "./download-button"
import { ResumeSheet } from "./resume-sheet"

interface ResumeViewProps {
  html: string
  text: string
  model: ResumeModel
  fileStem: string
  /** A change is still being saved, so the text here is about to change. */
  waiting?: boolean
}

/** The browser uses the title as the file name of the PDF. */
function printAs(name: string) {
  const title = document.title
  document.title = name
  window.addEventListener("afterprint", () => (document.title = title), { once: true })
  window.print()
}

export function ResumeActions({ text, fileStem, waiting = false }: Pick<ResumeViewProps, "text" | "fileStem" | "waiting">) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={waiting} onClick={() => printAs(`${fileStem}-resume`)}>
          Print or save as PDF
        </Button>
        <DownloadButton content={text} filename={`${fileStem}-resume.txt`} mimeType="text/plain" label="Download as text" disabled={waiting} />
        <CopyButton text={text} label="Copy the text" disabled={waiting} />
      </div>
      <p className="text-sm text-muted-foreground">For a PDF, choose “Save as PDF” in the print window.</p>
    </div>
  )
}

export function ResumePreview({ html, model }: Pick<ResumeViewProps, "html" | "model">) {
  // The printer copy sits next to the app, not inside it, so everything else can be left out of the print.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  return (
    <>
      <iframe title="Resume preview" srcDoc={html} sandbox="" className="h-[70vh] max-h-[60rem] min-h-96 w-full rounded-sm border bg-white" />
      {ready && createPortal(<ResumeSheet model={model} />, document.body)}
    </>
  )
}
