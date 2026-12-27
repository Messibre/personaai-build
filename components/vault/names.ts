/** "React, Go; SQL" as separate names, without doubles. */
export function splitNames(typed: string): string[] {
  return addNames([], typed)
}

export function addNames(names: readonly string[], typed: string): string[] {
  const all = [...names]
  for (const part of typed.split(/[,;\n]/)) {
    const name = part.trim()
    if (name && !all.some((other) => other.toLowerCase() === name.toLowerCase())) all.push(name)
  }
  return all
}
