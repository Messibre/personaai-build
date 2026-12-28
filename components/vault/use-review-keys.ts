"use client"

import { useEffect, useState } from "react"

const NAME = "personaai.review-keys"

/** Single letter keys can get in the way of voice control, so they can be turned off. The choice stays on this device. */
export function useReviewKeys(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true)
  useEffect(() => {
    try {
      setOn(window.localStorage.getItem(NAME) !== "off")
    } catch {
      // Storage is blocked. The keys are then on until the user turns them off again.
    }
  }, [])
  return [
    on,
    (next) => {
      setOn(next)
      try {
        window.localStorage.setItem(NAME, next ? "on" : "off")
      } catch {
        // As above: it counts for this visit only.
      }
    },
  ]
}
