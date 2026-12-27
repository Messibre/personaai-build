"use client"

import { useEffect, useRef } from "react"

/** When a screen changes without loading a page, focus goes to its title, so nobody is left at the old place. */
export function useFocusTitle(screen: string): void {
  const last = useRef(screen)
  useEffect(() => {
    if (last.current === screen) return
    last.current = screen
    const title = document.querySelector<HTMLElement>("#main h1")
    if (!title) return
    title.tabIndex = -1
    title.style.outline = "none"
    title.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [screen])
}
