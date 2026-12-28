"use client"

import { useEffect, useRef, useState } from "react"
import { asFailure, type RequestFailure } from "@/lib/client/request"

const SLOW_AFTER_MS = 20_000

/** One slow job at a time that the user can stop. `doing` says what happens right now, or null. */
export function useTask() {
  const [doing, setDoing] = useState<string | null>(null)
  const [slow, setSlow] = useState(false)
  const [failure, setFailure] = useState<RequestFailure | null>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  async function run(work: (say: (doing: string) => void, signal: AbortSignal) => Promise<void>): Promise<void> {
    running.current?.abort()
    const task = new AbortController()
    running.current = task
    setFailure(null)
    setSlow(false)
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    try {
      await work(setDoing, task.signal)
    } catch (error) {
      // Stopped by the user: nothing went wrong.
      if (!task.signal.aborted) setFailure(asFailure(error))
    } finally {
      clearTimeout(timer)
      if (running.current === task) setDoing(null)
    }
  }
  const stop = () => {
    running.current?.abort()
    running.current = null
    setDoing(null)
  }
  return { doing, slow, failure, setFailure, run, stop }
}
