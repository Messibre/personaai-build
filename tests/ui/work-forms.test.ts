import { describe, expect, it } from "vitest"
import { contactOf, saveContact } from "@/components/settings/contact"
import { addFirstWork, type FirstWork } from "@/components/start/first-work"
import { addTyped } from "@/components/vault/add-form"
import { addNames, splitNames } from "@/components/vault/names"
import { createEmptyVault, DEFAULT_VAULT_NAME } from "@/lib/vault/ops"
import { nameNeedsConfirm, reviewItems, usableVault } from "@/lib/vault/usable"
import { loadAlexVault } from "../vault/helpers"

const empty = () => createEmptyVault(DEFAULT_VAULT_NAME)
const typed: FirstWork = { name: "Sam Lee", kind: "project", project: "Booking page", title: "", company: "", fact: "Built the booking page" }

describe("typing the first work by hand", () => {
  it("is ready to use at once, with nothing left to check", () => {
    const vault = addFirstWork(empty(), typed, true)
    expect(reviewItems(vault)).toEqual([])
    expect(usableVault(vault)).toMatchObject({ person: { name: "Sam Lee" }, projects: [{ name: "Booking page", facts: [{ text: typed.fact, source: "user", confirmed: true }] }] })
  })
  it("works for a job too, and leaves a known name alone", () => {
    const vault = addFirstWork(loadAlexVault(), { ...typed, kind: "job", title: "Nurse", company: "City Clinic" }, false)
    expect(vault.person.name).toBe("Alex Chen")
    expect(vault.experience.at(-1)).toMatchObject({ title: "Nurse", company: "City Clinic", confirmed: true, facts: [{ kind: "role" }] })
  })
  it.each([
    [{ name: " " }, /name/],
    [{ project: "" }, /project name/],
    [{ kind: "job" as const }, /job title/],
    [{ fact: "  " }, /one thing/],
  ])("says what is missing: %j", (gap, message) => expect(() => addFirstWork(empty(), { ...typed, ...gap }, true)).toThrow(message))
})

describe("adding by hand in My work", () => {
  it("adds a project with a link typed without https", () => {
    const { vault, open } = addTyped(empty(), "project", { name: "Tool", url: "example.com/tool", tools: "Go, go; SQL" })
    expect(vault.projects[0]).toMatchObject({ id: open, url: "https://example.com/tool", techs: ["Go", "SQL"], detailsConfirmed: true })
  })
  it("refuses a link that could run code", () => {
    expect(() => addTyped(empty(), "project", { name: "Tool", url: "javascript:alert(1)" })).toThrow(/link/)
  })
  it("adds several skills, confirmed, and asks for at least one", () => {
    expect(addTyped(empty(), "skill", { skills: "React, Vue" }).vault.skills).toMatchObject([{ name: "React", confirmed: true }, { name: "Vue", source: "user" }])
    expect(() => addTyped(empty(), "skill", { skills: " , " })).toThrow(/at least one/)
  })
})

it("splits names without doubles", () => {
  expect(splitNames(" a, B;b\nc,,")).toEqual(["a", "B", "c"])
  expect(addNames(["Go"], "go, Rust")).toEqual(["Go", "Rust"])
})

describe("contact details", () => {
  it("confirms the name and completes links", () => {
    const vault = saveContact(empty(), { name: "Sam Lee", email: " sam@example.com ", links: "example.com\n\nhttps://example.com\n" })
    expect(nameNeedsConfirm(vault)).toBe(false)
    expect(vault.person).toMatchObject({ name: "Sam Lee", email: "sam@example.com", links: ["https://example.com"] })
  })
  it("can remove the email, and never shows a placeholder as a name", () => {
    expect(saveContact(loadAlexVault(), { ...contactOf(loadAlexVault()), email: "" }).person).not.toHaveProperty("email")
    expect(contactOf(empty()).name).toBe("")
  })
  it("names the field that is wrong", () => {
    const good = contactOf(loadAlexVault())
    expect(() => saveContact(loadAlexVault(), { ...good, email: "nope" })).toThrow(/email address/)
    expect(() => saveContact(loadAlexVault(), { ...good, links: "javascript:alert(1)" })).toThrow(/javascript:alert/)
  })
})
