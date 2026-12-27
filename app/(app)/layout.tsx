import type { ReactNode } from "react"
import { AccessCodePrompt } from "@/components/security/access-code-prompt"
import { VaultProvider } from "@/lib/client/use-vault"

/** All private pages. They share one open vault. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <VaultProvider>
      {children}
      <AccessCodePrompt />
    </VaultProvider>
  )
}
