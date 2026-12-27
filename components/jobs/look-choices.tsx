"use client"

import { useEffect, useRef, useState } from "react"
import { send } from "@/lib/client/request"
import { TEMPLATE_CATALOG, VISIBLE_TEMPLATES } from "@/lib/templates/catalog"
import { COLOR_SCHEMES, type ColorScheme, type TemplateStyle } from "@/lib/types"

const COLOURS = Object.keys(COLOR_SCHEMES) as ColorScheme[]
const loaded = new Map<string, string>()

export const lookSummary = (template: TemplateStyle, colorScheme: ColorScheme) =>
  `${TEMPLATE_CATALOG.find((entry) => entry.id === template)?.label ?? template}, ${COLOR_SCHEMES[colorScheme].label}`

/** A small live page with sample text. It is loaded only when it comes near the screen. */
function Thumbnail({ template, colorScheme }: { template: TemplateStyle; colorScheme: ColorScheme }) {
  const box = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(false)
  const [failed, setFailed] = useState(false)
  const key = `${template}:${colorScheme}`
  const [shown, setShown] = useState<{ key: string; html: string } | null>(() => (loaded.has(key) ? { key, html: loaded.get(key) ?? "" } : null))

  useEffect(() => {
    if (!box.current || near) return
    const watch = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "200px" })
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [near])

  useEffect(() => {
    if (!near) return
    const saved = loaded.get(key)
    if (saved) return setShown({ key, html: saved })
    const stop = new AbortController()
    setFailed(false)
    send(`/api/tailor/template-preview?template=${template}&colorScheme=${colorScheme}`, { signal: stop.signal })
      .then((response) => response.text())
      .then(
        (html) => {
          loaded.set(key, html)
          if (!stop.signal.aborted) setShown({ key, html })
        },
        () => !stop.signal.aborted && setFailed(true),
      )
    return () => stop.abort()
  }, [near, key, template, colorScheme])

  return (
    <span ref={box} className="block">
      <span className="relative block h-[120px] w-[160px] max-w-full overflow-hidden rounded-sm border bg-muted sm:h-[156px] sm:w-[208px]">
        {shown && !failed && (
          <iframe
            aria-hidden
            tabIndex={-1}
            title=""
            srcDoc={shown.html}
            sandbox=""
            className="pointer-events-none absolute start-0 top-0 h-[960px] w-[1280px] origin-top-left scale-[0.125] bg-white sm:scale-[0.1625]"
          />
        )}
        {failed && <span className="absolute inset-0 grid place-items-center p-2 text-center text-sm text-muted-foreground">No preview right now</span>}
      </span>
    </span>
  )
}

interface LookChoicesProps {
  template: TemplateStyle
  colorScheme: ColorScheme
  onChange: (look: { template: TemplateStyle; colorScheme: ColorScheme }) => void
  disabled?: boolean
}

export function LookChoices({ template, colorScheme, onChange, disabled }: LookChoicesProps) {
  return (
    <div className="flex flex-col gap-6 pb-3">
      <fieldset disabled={disabled}>
        <legend className="font-semibold">Colour</legend>
        <div className="flex flex-wrap gap-x-5">
          {COLOURS.map((id) => (
            <label key={id} className="flex min-h-11 cursor-pointer items-center gap-2">
              <input type="radio" name="colour" checked={colorScheme === id} onChange={() => onChange({ template, colorScheme: id })} className="size-5 accent-primary" />
              <span aria-hidden className="size-4 rounded-full border" style={{ background: COLOR_SCHEMES[id].primary }} />
              {COLOR_SCHEMES[id].label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend className="font-semibold">Template</legend>
        <p className="text-sm text-muted-foreground">The small pages show sample text.</p>
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] sm:gap-x-5">
          {VISIBLE_TEMPLATES.map((entry) => (
            <label key={entry.id} className="flex cursor-pointer flex-col gap-2 rounded-sm has-checked:outline-2 has-checked:outline-offset-4 has-checked:outline-primary">
              <Thumbnail template={entry.id} colorScheme={colorScheme} />
              <span className="flex min-h-6 items-start gap-2">
                <input type="radio" name="template" checked={template === entry.id} onChange={() => onChange({ template: entry.id, colorScheme })} className="mt-0.5 size-5 shrink-0 accent-primary" />
                <span className="min-w-0">
                  <span className="block font-medium">{entry.label}</span>
                  <span className="block text-sm text-muted-foreground">{entry.description}</span>
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
