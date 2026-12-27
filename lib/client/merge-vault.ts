import type { Education, Experience, Fact, Project, Skill, Vault } from "@/lib/schemas/vault"

/*
 * Two tabs changed the same vault. Changes to different things are both kept without asking.
 * When both tabs changed one thing, the saved version stays and the user is asked.
 */

export interface Clash {
  id: string
  /** The project, job or part of the vault it belongs to. */
  where: string
  /** What this tab has. */
  mine: string
  /** What the other tab saved. */
  theirs: string
  /** Puts this tab's version in place of the saved one. */
  useMine: (vault: Vault) => Vault
  /** Only for facts: keeps the saved one and adds this tab's text beside it. */
  keepBoth?: (vault: Vault) => Vault
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

type OnClash<T> = (mine: T, theirs: T) => void

/** Follows the order of `theirs`. New items from this tab go to the end. */
function mergeList<T>(base: T[], mine: T[], theirs: T[], key: (item: T) => string, clash: OnClash<T>, mergeItem?: (base: T, mine: T, theirs: T) => T): T[] {
  const index = (items: T[]) => new Map(items.map((item) => [key(item), item]))
  const [before, here, there] = [index(base), index(mine), index(theirs)]
  const result: T[] = []
  for (const [id, saved] of there) {
    const old = before.get(id)
    const own = here.get(id)
    if (own === undefined) {
      // This tab removed it. If the other tab changed it since, keep it: a removal is easy to repeat, lost text is not.
      if (old === undefined || !same(old, saved)) result.push(saved)
    } else if (old !== undefined && mergeItem) {
      result.push(mergeItem(old, own, saved))
    } else {
      if (old === undefined || same(old, own) || same(own, saved)) result.push(saved)
      else if (same(old, saved)) result.push(own)
      else {
        clash(own, saved)
        result.push(saved)
      }
    }
  }
  for (const [id, own] of here) {
    if (there.has(id)) continue
    const old = before.get(id)
    if (old === undefined || !same(old, own)) result.push(own)
  }
  return result
}

const span = (item: { start?: string; end?: string }) => (item.start || item.end ? ` (${item.start ?? "?"} to ${item.end ?? "now"})` : "")

export function mergeVaults(base: Vault, mine: Vault, theirs: Vault): { vault: Vault; clashes: Clash[] } {
  const clashes: Clash[] = []

  const mergeFacts = (list: "projects" | "experience", ownerId: string, where: string, old: Fact[], own: Fact[], saved: Fact[]) => {
    const change = (vault: Vault, facts: (current: Fact[]) => Fact[]): Vault => {
      const apply = <T extends { id: string; facts: Fact[] }>(items: T[]) => items.map((item) => (item.id === ownerId ? { ...item, facts: facts(item.facts) } : item))
      return list === "projects" ? { ...vault, projects: apply(vault.projects) } : { ...vault, experience: apply(vault.experience) }
    }
    return mergeList(old, own, saved, (fact) => fact.id, (mineFact, theirFact) => {
      clashes.push({
        id: mineFact.id,
        where,
        mine: mineFact.text,
        theirs: theirFact.text,
        useMine: (vault) => change(vault, (facts) => facts.map((fact) => (fact.id === mineFact.id ? mineFact : fact))),
        ...(mineFact.text === theirFact.text
          ? {}
          : { keepBoth: (vault: Vault) => change(vault, (facts) => [...facts, { ...mineFact, id: crypto.randomUUID() }]) }),
      })
    })
  }

  /** The item without its facts, so a changed title and a changed fact do not count as the same thing. */
  const mergeOwner = <T extends Project | Experience>(list: "projects" | "experience", name: (item: T) => string, describe: (item: T) => string) => (old: T, own: T, saved: T): T => {
    const facts = mergeFacts(list, saved.id, name(saved), old.facts, own.facts, saved.facts)
    const head = ({ facts: _facts, ...rest }: T) => rest
    let result = saved
    if (!same(head(old), head(own)) && !same(head(own), head(saved))) {
      if (same(head(old), head(saved))) result = own
      else {
        clashes.push({
          id: saved.id,
          where: name(saved),
          mine: describe(own),
          theirs: describe(saved),
          useMine: (vault) => {
            const swap = <U extends { id: string; facts: Fact[] }>(items: U[]) => items.map((item) => (item.id === saved.id ? { ...item, ...head(own) } : item))
            return list === "projects" ? { ...vault, projects: swap(vault.projects) } : { ...vault, experience: swap(vault.experience) }
          },
        })
      }
    }
    return { ...result, facts }
  }

  const never = () => undefined
  const projects = mergeList(base.projects, mine.projects, theirs.projects, (item) => item.id, never,
    mergeOwner<Project>("projects", (item) => item.name, (item) => [item.name, item.primaryLanguage, ...item.techs].filter(Boolean).join(", ")))
  const experience = mergeList(base.experience, mine.experience, theirs.experience, (item) => item.id, never,
    mergeOwner<Experience>("experience", (item) => item.company, (item) => `${item.title}, ${item.company}${span(item)}`))

  const describeSchool = (item: Education) => `${[item.degree, item.institution].filter(Boolean).join(", ")}${span(item)}`
  const education = mergeList(base.education, mine.education, theirs.education, (item) => item.id, (own, saved) =>
    clashes.push({
      id: own.id, where: "Education", mine: describeSchool(own), theirs: describeSchool(saved),
      useMine: (vault) => ({ ...vault, education: vault.education.map((item) => (item.id === own.id ? own : item)) }),
    }))
  const skillKey = (skill: Skill) => skill.name.toLowerCase()
  // Both tabs can only confirm or respell a skill with the same name, so the confirmed one is what the user wants.
  const skills = mergeList(base.skills, mine.skills, theirs.skills, skillKey, never)

  const person: Vault["person"] = { ...theirs.person }
  const nameOf = (value: Vault) => ({ name: value.person.name, nameConfirmed: value.person.nameConfirmed })
  if (!same(nameOf(base), nameOf(mine)) && !same(nameOf(mine), nameOf(theirs))) {
    if (same(nameOf(base), nameOf(theirs))) Object.assign(person, nameOf(mine))
    else {
      clashes.push({ id: "name", where: "Your name", mine: mine.person.name, theirs: theirs.person.name, useMine: (vault) => ({ ...vault, person: { ...vault.person, ...nameOf(mine) } }) })
    }
  }
  if (base.person.email !== mine.person.email && mine.person.email !== theirs.person.email) {
    if (base.person.email === theirs.person.email) person.email = mine.person.email
    else {
      clashes.push({
        id: "email", where: "Your email", mine: mine.person.email ?? "No email", theirs: theirs.person.email ?? "No email",
        useMine: (vault) => ({ ...vault, person: { ...vault.person, email: mine.person.email } }),
      })
    }
  }
  person.links = mergeList(base.person.links, mine.person.links, theirs.person.links, (link) => link, never)

  const vault: Vault = {
    ...theirs,
    person,
    projects,
    experience,
    education,
    skills,
    github: same(base.github, mine.github) ? theirs.github : mine.github,
    tailoringPreferences: same(base.tailoringPreferences, mine.tailoringPreferences) ? theirs.tailoringPreferences : mine.tailoringPreferences,
  }
  return { vault, clashes }
}
