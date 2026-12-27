import { Button } from "@/components/ui/button"

export function BackButton({ onBack, children = "Back" }: { onBack: () => void; children?: string }) {
  return (
    <Button type="button" variant="ghost" onClick={onBack}>
      {children}
    </Button>
  )
}
