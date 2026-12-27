import skills from "./skills.json"

/* Apart from the analyzer, which needs the server, so the browser can match with the same rules. */

type Skill = (typeof skills)[number]

export function matchesFor(line: string): Skill[] {
  const source = line.toLowerCase()
  return skills.filter((skill) => skill.aliases.some((alias) => {
    const value = alias.toLowerCase()
    if (value.length < 3 && !["go", "c++", "c#"].includes(value)) return false
    const pattern = new RegExp(`(?<![a-z0-9+#.])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9+#])`, "i")
    return pattern.test(source) && (value !== "go" || /\b(golang|programming|language|experience)\b/i.test(source))
  }))
}
