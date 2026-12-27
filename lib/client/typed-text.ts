"use client"

import { useEffect, useState } from "react"
import { getBetaCode, setBetaCode } from "@/lib/security/beta-code"

const PREFIX = "personaai.typed."

/** Holds only a time. When it changes, every tab of this browser drops what was typed in it. */
const FORGOTTEN = "personaai.forgotten"

function clearTab(): void {
  const code = getBetaCode()
  window.sessionStorage.clear()
  if (code) setBetaCode(code)
}

/** Call it before typed text is read. True when another tab was locked since this one last looked. */
export function dropForgotten(): boolean {
  try {
    const last = window.localStorage.getItem(FORGOTTEN)
    if (!last || window.sessionStorage.getItem(FORGOTTEN) === last) return false
    clearTab()
    window.sessionStorage.setItem(FORGOTTEN, last)
    return true
  } catch {
    return false
  }
}

/** For the frame of the app: when another tab locks or deletes the work, this one starts again without it. */
export function useForgetWithOtherTabs(): void {
  useEffect(() => {
    const listen = (event: StorageEvent) => {
      if (event.key === FORGOTTEN && dropForgotten()) window.location.reload()
    }
    window.addEventListener("storage", listen)
    return () => window.removeEventListener("storage", listen)
  }, [])
}

function read(name: string): string {
  try {
    dropForgotten()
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

/** When the work is locked or deleted, or other work is opened, nothing that was typed may stay in any tab. The access code may. */
export function forgetTypedText(): void {
  try {
    clearTab()
    const now = `${Date.now()}`
    window.localStorage.setItem(FORGOTTEN, now)
    window.sessionStorage.setItem(FORGOTTEN, now)
  } catch {
    // Storage is blocked, so there is nothing in it.
  }
}
