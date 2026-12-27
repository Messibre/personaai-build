"use client"

import { useEffect, useState } from "react"
import { getBetaCode, setBetaCode } from "@/lib/security/beta-code"

const PREFIX = "personaai.typed."

function read(name: string): string {
  try {
    return window.sessionStorage.getItem(PREFIX + name) ?? ""
  } catch {
    // Storage is blocked. The text then lives as long as the page.
    return ""
  }
}

function write(name: string, text: string): void {
  try {
    if (text) window.sessionStorage.setItem(PREFIX + name, text)
    else window.sessionStorage.removeItem(PREFIX + name)
  } catch {
    // As above: nothing to do, the text is still in the field.
  }
}

/** Text that survives a reload of this tab. Give it an empty text when it is saved, and the copy is gone. */
export function useTypedText(name: string): [text: string, setText: (text: string) => void, ready: boolean] {
  const [text, setText] = useState("")
  const [ready, setReady] = useState(false)
  // After the first render, because the server does not have it.
  useEffect(() => {
    setText(read(name))
    setReady(true)
  }, [name])
  return [
    text,
    (next) => {
      setText(next)
      write(name, next)
    },
    ready,
  ]
}

/** When the work is locked or deleted, nothing that was typed about it may stay in this tab. The access code may. */
export function forgetTypedText(): void {
  const code = getBetaCode()
  try {
    window.sessionStorage.clear()
  } catch {
    // Storage is blocked, so there is nothing in it.
  }
  if (code) setBetaCode(code)
}
