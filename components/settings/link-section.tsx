"use client"

import { useEffect, useRef } from "react"
import { Notice } from "@/components/site/notice"
import { useHeldLink } from "@/lib/client/use-held-link"
import type { LinkInfo, VaultSession } from "@/lib/client/vault-session"
import { NewLink } from "./new-link"
import { SaveLink } from "./save-link"

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" })

export function LinkSection({ vaultId, link, session }: { vaultId: string; link: LinkInfo; session: VaultSession }) {
  const secret = useHeldLink(vaultId)
  const box = useRef<HTMLDivElement>(null)
  const before = useRef(secret)
  // The button that was pressed is gone now, so focus follows to what took its place.
  useEffect(() => {
    if (before.current !== secret) box.current?.focus()
    before.current = secret
  }, [secret])

  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-5 outline-none">
      {secret ? (
        <>
          <p>This is your link. You see it only now, so save it: in a password manager, in a note, or as a file.</p>
          <SaveLink secret={secret} session={session} />
        </>
      ) : (
        <>
          <p>
            Made on {day.format(new Date(link.createdAt))}.{" "}
            {link.savedAt ? <span className="font-medium text-supported">You checked that you saved it.</span> : link.legacy ? null : "You have not checked yet that you saved it."}
          </p>
          {link.legacy ? (
            <Notice tone="caution" title="This is an old link">
              Old links had the key in the address. It can still be in the browser history of a device where you used it. Make a new link to be safe.
            </Notice>
          ) : (
            !link.savedAt && <p className="text-muted-foreground">We cannot show it again. If you do not have it, make a new one now. Without a link you cannot get back in when this device is locked.</p>
          )}
          <NewLink vaultId={vaultId} session={session} main={!link.savedAt} />
        </>
      )}
    </div>
  )
}
