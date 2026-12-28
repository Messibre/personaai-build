import { FactLine } from "@/components/site/support"
import { sameText, sourceLabel } from "@/lib/client/review"
import type { FactSource } from "@/lib/schemas/vault"

/** The line from a claim down to where it came from. */
export function Evidence({ text, source, evidence }: { text: string; source: FactSource; evidence?: string }) {
  if (!evidence) return <p className="text-muted-foreground">{sourceLabel(source)}{source === "user" ? "." : ". There is no quote for this."}</p>
  if (sameText(text, evidence)) {
    return (
      <div className="thread text-muted-foreground">
        <p>{sourceLabel(source)}, word for word.</p>
      </div>
    )
  }
  return <FactLine source={sourceLabel(source)}>“{evidence}”</FactLine>
}
