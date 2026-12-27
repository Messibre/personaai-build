import { useCallback, useEffect, useState } from "react"
import { asFailure, type RequestFailure } from "./request"

export type Loaded<T> = { status: "loading" } | { status: "failed"; failure: RequestFailure } | { status: "ready"; data: T }

/** Loads once when the screen opens, and again on `reload`. `load` must keep its identity between renders. */
export function useLoaded<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<Loaded<T>>({ status: "loading" })
  const [round, setRound] = useState(0)
  useEffect(() => {
    const stop = new AbortController()
    load(stop.signal).then(
      (data) => !stop.signal.aborted && setState({ status: "ready", data }),
      (error: unknown) => !stop.signal.aborted && setState({ status: "failed", failure: asFailure(error) }),
    )
    return () => stop.abort()
  }, [load, round])
  const reload = useCallback(() => {
    setState({ status: "loading" })
    setRound((value) => value + 1)
  }, [])
  const update = useCallback((data: T) => setState({ status: "ready", data }), [])
  return { state, reload, update }
}
