"use client"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

/** Says what is happening now. No percentage, because nobody knows it. */
export function Working({ doing, slow, onStop }: { doing: string; slow: boolean; onStop: () => void }) {
  return (
    <div className="flex flex-col items-start gap-5">
      <p role="status" className="flex items-start gap-3 text-lg">
        <Spinner aria-hidden className="mt-1 size-5 shrink-0 text-supported" />
        <span>
          {doing}
          {slow && <span className="block text-base text-muted-foreground">Still working. This one takes longer than usual.</span>}
        </span>
      </p>
      <Button type="button" variant="outline" autoFocus onClick={onStop}>
        Stop
      </Button>
    </div>
  )
}
