"use client"

import { useId, type HTMLAttributes, type ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

interface FieldProps extends Omit<HTMLAttributes<HTMLElement>, "onChange"> {
  label: string
  value: string
  onText: (text: string) => void
  hint?: ReactNode
  optional?: boolean
  problem?: string | null
  /** More than one line. */
  long?: boolean
  maxLength?: number
  type?: string
  autoComplete?: string
  required?: boolean
}

/** A label, a field and its help. The count appears only when the end is near. */
export function Field({ label, value, onText, hint, optional, problem, long, maxLength, type, ...rest }: FieldProps) {
  const id = useId()
  const nearEnd = maxLength !== undefined && value.length > maxLength * 0.8
  const shared = { ...rest, id, value, maxLength, "aria-invalid": problem ? true : undefined, "aria-describedby": `${id}-hint ${id}-problem` }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label} {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </label>
      {long ? <Textarea {...shared} onChange={(event) => onText(event.target.value)} /> : <Input {...shared} type={type} onChange={(event) => onText(event.target.value)} />}
      <p id={`${id}-hint`} className="text-sm text-muted-foreground empty:hidden">
        {hint}
        {nearEnd && ` ${maxLength - value.length} characters left.`}
      </p>
      <p id={`${id}-problem`} role="alert" className="text-destructive empty:hidden">
        {problem}
      </p>
    </div>
  )
}
