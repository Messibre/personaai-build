import Link from "next/link"
import { PublicPage, PublicRow, textLink } from "@/components/public/public-page"
import { Notice } from "@/components/site/notice"
import { legalFacts } from "@/lib/seo/legal"
import { publicMetadata } from "@/lib/seo/metadata"

export const generateMetadata = () =>
  publicMetadata({
    path: "/privacy",
    title: "Privacy: what is stored, where and for how long · PersonaAI",
    description: "What PersonaAI stores, for how long, what is sent to Google Gemini and GitHub, which cookie is used, and how to download or delete your work.",
  })

const STORED = [
  { what: "Your saved work", detail: "Your name, contact details, facts, projects, jobs you held, education and skills, with the source text each fact came from.", how: "Until you delete it. Nothing deletes it for you." },
  { what: "Your jobs", detail: "The full text of each posting you paste, your choices, the draft, and what the check took out.", how: "Until you delete the job or all your work. Nothing deletes it for you. The result of a check counts for 7 days. After that, a draft must be checked again before you can publish it." },
  { what: "Your public pages", detail: "The address of each page, the job title and company, and whether the page is live. The page itself is public.", how: "The page stays up until you take it down. A short record of the page can stay after that." },
  { what: "Your private link", detail: "Only a hash: a fingerprint that cannot be turned back into the link.", how: "Until you make a new link or delete your work." },
  { what: "Browsers you opened", detail: "A hash of the cookie, so the site knows which work to show.", how: "30 days." },
  { what: "Quick fit check", detail: "The job title, one thing that was missing, and the names of the public projects that fit. The posting and your resume are not saved.", how: "24 hours." },
  { what: "Limits on use", detail: "A hash of your internet address and a count, so that one visitor cannot use up the service.", how: "Until the limit starts again. That is a day at most." },
  { what: "Reports about a page", detail: "The page, the reason and the text you wrote.", how: "180 days. Nothing about you is saved with it, except what you write yourself." },
] as const

export default function PrivacyPage() {
  const facts = legalFacts()
  const known = facts.filter((fact) => fact.value !== null)
  const missing = facts.filter((fact) => fact.value === null)
  return (
    <PublicPage title="Privacy" intro="What this site stores, where it goes, and how you get it back or delete it.">
      <div className="flex flex-col gap-14">
        {missing.length > 0 && (
          <Notice tone="caution" title="The owner of this site must add:">
            <ul className="list-disc ps-5">
              {missing.map((fact) => (
                <li key={fact.env}>{fact.missing}</li>
              ))}
            </ul>
            <p className="pt-2">We do not know these, so we do not guess. Do not save sensitive work here until they are filled in.</p>
          </Notice>
        )}
        {known.length > 0 && (
          <section aria-label="About the owner">
            {known.map((fact) => (
              <PublicRow key={fact.env} title={fact.label}>
                <p>{fact.value}</p>
              </PublicRow>
            ))}
          </section>
        )}

        <section aria-labelledby="stored">
          <h2 id="stored" className="pb-5 text-3xl">
            What is stored, and for how long
          </h2>
          {STORED.map(({ what, detail, how }) => (
            <PublicRow key={what} title={what} level={3}>
              <p>{detail}</p>
              <p className="text-muted-foreground">
                <span className="font-semibold text-foreground">Kept:</span> {how}
              </p>
            </PublicRow>
          ))}
        </section>

        <section aria-labelledby="places">
          <h2 id="places" className="pb-5 text-3xl">
            Who else gets some of it
          </h2>
          <PublicRow title="Upstash" level={3}>
            <p>The database. The owner of this site chose it and controls it. Everything in the list above is stored there, except the public pages. The owner can technically read it.</p>
          </PublicRow>
          <PublicRow title="Google Gemini" level={3}>
            <p>The AI model that writes and checks text. It gets:</p>
            <ul className="list-disc ps-5">
              <li>the posting, or what the posting asks for, and your confirmed facts, to write and check a draft</li>
              <li>your resume text, when you import a resume</li>
              <li>the text of a project, when you ask for suggested answers about it</li>
              <li>the posting, when the quick fit check is set up to use it</li>
            </ul>
            <p>Facts you did not confirm are not used to write a draft.</p>
          </PublicRow>
          <PublicRow title="Vercel" level={3}>
            <p>Runs this site and hosts the pages you publish, in the account of the owner of this site. A published page is open to everyone. Search engines are asked to stay away from it unless you choose otherwise.</p>
          </PublicRow>
          <PublicRow title="GitHub" level={3}>
            <p>When you give a GitHub username, the site asks GitHub for the public repositories of that name: descriptions, languages, README files and recent commit messages. It does not sign in as you and cannot see private ones.</p>
          </PublicRow>
          <PublicRow title="The site of a job posting" level={3}>
            <p>If you give the quick fit check a web address, our server opens that address. Your own internet address is not passed on.</p>
          </PublicRow>
        </section>

        <section aria-labelledby="browser">
          <h2 id="browser" className="pb-5 text-3xl">
            In your browser
          </h2>
          <PublicRow title="One cookie" level={3}>
            <p>It is set when you start or open your private link. Without it, the site cannot know which work is yours. It lasts 30 days. There are no tracking cookies and no advertising.</p>
          </PublicRow>
          <PublicRow title="Things kept on your device" level={3}>
            <p>Your choice of light or dark, whether the review keys are on, an access code if you typed one, and text you typed but did not save yet, such as a posting. That text is gone when you close the tab.</p>
          </PublicRow>
          <PublicRow title="Counting visits" level={3}>
            <p>Vercel Web Analytics counts visits to the start page, the quick fit check, this page and Help. It is not loaded on any page that shows your work.</p>
          </PublicRow>
        </section>

        <section aria-labelledby="control">
          <h2 id="control" className="pb-5 text-3xl">
            Download or delete it
          </h2>
          <PublicRow title="Download" level={3}>
            <p>Settings gives you one file with your saved work, your jobs and your pages.</p>
          </PublicRow>
          <PublicRow title="Delete" level={3}>
            <p>You can delete one job, or all your work at once. When you delete everything, you choose whether your public pages are taken down too. If you leave them online, we keep only their addresses, so that the owner of this site can still take them down. For one hour we also keep a hash of an internal number, so that a slow tab cannot bring your work back. A deletion cannot be undone.</p>
            <p>You need your private link, or a browser that still opens your work. Without it we cannot tell which work is yours.</p>
          </PublicRow>
          <p className="border-t pt-5">
            <Link href="/settings" className={`${textLink} inline-flex min-h-11 items-center`}>
              Open Settings
            </Link>
          </p>
        </section>
      </div>
    </PublicPage>
  )
}
