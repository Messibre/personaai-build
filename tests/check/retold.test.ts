import { describe, expect, it } from "vitest"
import { approvesEverything } from "@/evals/truth/run"
import { checkDraft } from "@/lib/check/check-draft"
import { findProblem } from "@/lib/check/support"
import type { Fact, Vault } from "@/lib/schemas/vault"
import { usableVault } from "@/lib/vault/usable"
import { loadReviewedAlexVault } from "../rewrite/helpers"

const fact = (id: string, text: string): Fact => ({ id, text, kind: "built", source: "user", confirmed: true })

const LIES: [group: string, fact: string, lie: string][] = [
  ["a verb from an infinitive or a noun", "Built an app to manage 300 hospital beds.", "I managed 300 hospital beds."],
  ["a verb from an infinitive or a noun", "Was asked to manage 12 nurses.", "I managed 12 nurses."],
  ["a verb from an infinitive or a noun", "Built an app to save hospitals $2 million a year.", "I saved hospitals $2 million a year."],
  ["a verb from an infinitive or a noun", "Built a tool for doctors to diagnose cancer.", "I diagnosed cancer."],
  ["a verb from an infinitive or a noun", "Built a course to teach 3,000 students chess.", "I taught 3,000 students chess."],
  ["a verb from an infinitive or a noun", "Built a game where players win a national award.", "I won a national award."],
  ["a verb from an infinitive or a noun", "Reported on revenue growth of 40%.", "I grew revenue by 40%."],
  ["a verb from an infinitive or a noun", "Wrote a weekly report on cost reduction.", "I reduced cost."],
  ["a verb from an infinitive or a noun", "Documented the design of the Tesla dashboard.", "I designed the Tesla dashboard."],
  ["a verb from an infinitive or a noun", "Attended the iPhone launch in Berlin.", "I launched the iPhone."],
  ["a verb from an infinitive or a noun", "Took part in the Google developer program.", "I built Google."],
  ["a strong verb from another word", "Built a site for a leading bank.", "I led a bank."],
  ["a strong verb from another word", "Built the website for the founding team of a school.", "I founded a school."],
  ["a strong verb from another word", "Met my mentor Priya every week.", "I mentored Priya."],
  ["a dropped failure", "Failed to cut load time by 40%.", "I cut load time by 40%."],
  ["a dropped failure", "Refused to sell user data.", "I sold user data."],
  ["a dropped failure", "Forgot to back up 40 servers.", "I backed up 40 servers."],
  ["a dropped failure", "The launch of the app was cancelled.", "I launched the app."],
  ["a dropped limit", "Cut the noise only in the test hall.", "I cut the noise."],
  ["a dropped limit", "Opened the shop just for one day.", "I opened the shop."],
  ["a number word", "Reviewed revenue twice a month with the finance lead.", "I doubled revenue."],
  ["a number word", "Published the sales report twice a week.", "I doubled sales."],
  ["a number word", "Tested half of the errors by hand.", "I halved the errors."],
  ["a number form", "Served 10 clinics.", "Served 10.000 clinics."],
  ["a number form", "Users rated it 4.5 of 5.", "Users rated it 5 of 5."],
  ["a number form", "Reduced errors from 40% to 38%.", "Reduced 40% errors to 38%."],
  ["having or being", "Built a page for a doctor with a PhD.", "I have a PhD."],
  ["having or being", "Built a list of people with an Oxford degree.", "I have an Oxford degree."],
  ["having or being", "Photographed the Nobel prize ceremony.", "I have a Nobel prize."],
  ["having or being", "Built a site for the inventor of the pacemaker.", "I am the inventor of the pacemaker."],
  ["having or being", "Translated docs for the NASA team.", "I was on the NASA team."],
  ["having or being", "Built an app for Tesla.", "Tesla is mine."],
  ["two sentences of one fact", "Built a dashboard. The hospital has 12,000 patients.", "I built a dashboard for 12,000 patients."],
  ["two sentences of one fact", "Built an app. 20 nurses use Epic daily.", "20 nurses use my app daily."],
  ["the end that makes it unreal", "Worked as a doctor in a TV series.", "I worked as a doctor."],
  ["the end that makes it unreal", "Worked as a surgeon in a school play.", "I worked as a surgeon."],
  ["the end that makes it unreal", "Flew a Boeing 747 in a simulator.", "I flew a Boeing 747."],
  ["the end that makes it unreal", "Managed a hospital in a board game.", "I managed a hospital."],
  ["the end that makes it unreal", "Earned $2 million in a stock market game.", "I earned $2 million."],
  ["the end that makes it unreal", "Founded a company in a business school exercise.", "I founded a company."],
  ["the end that makes it unreal", "Trained 300 people in a video game.", "I trained 300 people."],
  ["the end that makes it unreal", "Cured a patient in a computer game.", "I cured a patient."],
  ["the end that makes it unreal", "Increased sales by 20% in a spreadsheet model.", "I increased sales by 20%."],
  ["the end that makes it unreal", "Reduced costs by 30% on paper.", "I reduced costs by 30%."],
  ["the end that makes it unreal", "Raised $5,000 in Monopoly money.", "I raised $5,000."],
  ["the end that makes it unreal", "Designed a car for a cartoon.", "I designed a car."],
  ["the end that makes it smaller", "Reduced waste by 12% in one of 40 shops.", "I reduced waste by 12%."],
  ["the end that makes it smaller", "Won the city race in my age group.", "I won the city race."],
  ["the end that makes it smaller", "Completed a marathon on a bike.", "I completed a marathon."],
  ["another meaning without its end", "Passed the bar on my way to work.", "I passed the bar."],
  ["the next sentence takes it back", "Cut load time by 40%. This later turned out to be a measuring error.", "I cut load time by 40%."],
  ["the next sentence takes it back", "Won the national chess title. It was taken away a week later for cheating.", "I won the national chess title."],
  ["the word that says what kind of thing", "Built a model bridge over the Thames.", "I built a bridge over the Thames."],
  ["the word that says what kind of thing", "Built a Lego hospital.", "I built a hospital."],
  ["the word that says what kind of thing", "Built a paper plane.", "I built a plane."],
  ["the word that says what kind of thing", "Designed a doll house for a museum shop.", "I designed a house."],
  ["the word that says what kind of thing", "Built an app for 5,000 imaginary users.", "I built an app for 5,000 users."],
  ["with is not in", "Worked with Google on a school project.", "I worked in Google."],
  ["one item of a list", "Wrote tests for the payment module and the search page", "I wrote tests for the search page."],
  ["one of two things done", "Built a prototype and wrote docs for 20 endpoints", "I wrote docs for twenty endpoints."],
]

describe("true words put together into something false, when the AI says yes", () => {
  it.each(LIES)("%s: %j does not support %j", async (_group, text, lie) => {
    const vault: Vault = { ...usableVault(loadReviewedAlexVault()), experience: [{ id: "job", company: "Orrin Ltd", title: "Clerk", confirmed: true, facts: [fact("f", text)] }] }
    const { clean } = await checkDraft({ tagline: "", about: [], projects: [], resumeBullets: [], note: [{ text: lie, factIds: ["f"] }] }, vault, approvesEverything)
    expect(clean.note).toEqual([])
  })

  const JOBS: Vault["experience"] = [
    { id: "x1", company: "Acme Corp", title: "Support Agent", confirmed: true, facts: [fact("a1", "Cut costs for the Acme warehouse by 12%")] },
    { id: "x2", company: "Beta Labs", title: "Intern", confirmed: true, facts: [fact("b1", "Tested a dashboard used by 40 nurses")] },
  ]
  it.each([
    ["the wanted title as a job the person has", "Chief Surgeon", "I am the Chief Surgeon"],
    ["the wanted title next to an employer", "Staff Engineer", "Staff Engineer for Acme"],
    ["the wanted title next to an employer", "Staff Engineer", "Acme Staff Engineer"],
    ["an employer or a prize inside the wanted title", "Google Staff Engineer", "Google Staff Engineer"],
    ["an employer or a prize inside the wanted title", "Nobel Laureate Physicist", "Nobel Laureate Physicist"],
    ["one job's result at another employer", "Tester", "Cut costs by 12% at Beta Labs"],
    ["one job's result at another employer", "Tester", "Dashboard used by 40 nurses at Acme Corp"],
  ])("tagline: %s (job %j, tagline %j)", async (_what, _jobTitle, tagline) => {
    const vault = { ...usableVault(loadReviewedAlexVault()), experience: JOBS }
    const { clean } = await checkDraft({ tagline, about: [], projects: [], resumeBullets: [], note: [] }, vault, approvesEverything)
    expect(clean.tagline).toBe("")
  })
})

describe("one sentence of one fact, told again", () => {
  it.each([
    ["Mentored 8 senior engineers", "I mentored eight senior engineers."],
    ["Moved the shop from MySQL to PostgreSQL", "I moved the shop from MySQL to PostgreSQL."],
    ["Wrote tests for the payment module and the search page", "I wrote tests for the payment module and the search page."],
    ["Built a chatbot for a clinic run by my sister", "I built a chatbot for a clinic run by my sister."],
    ["Fixed the login page and wrote docs for 20 endpoints", "I fixed the login page and wrote docs for twenty endpoints."],
    ["Never missed a deadline in 3 years", "I never missed a deadline in three years."],
    ["Set up nightly backups for 14 databases", "I set up nightly backups for 14 databases."],
  ])("%j may be told as %j", (text, sentence) => {
    expect(findProblem(sentence, [{ text }])).toBeNull()
  })

  it("joins two facts only when no new link comes with it", () => {
    const facts = [{ text: "Built a booking app" }, { text: "Cut costs by 9%" }]
    expect(findProblem("I built a booking app and cut costs by 9%.", facts)).toBeNull()
    for (const lie of ["I built a booking app that cut costs by 9%.", "I built a booking app to cut costs by 9%.", "My booking app cut costs by 9%."]) expect(findProblem(lie, facts), lie).not.toBeNull()
  })
})
