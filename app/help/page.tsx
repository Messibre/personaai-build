import Link from "next/link"
import { JsonLd } from "@/components/public/json-ld"
import { PublicPage, PublicRow, textLink } from "@/components/public/public-page"
import { HELP, HELP_QUESTIONS } from "@/lib/seo/faq"
import { faqData } from "@/lib/seo/json-ld"
import { publicMetadata } from "@/lib/seo/metadata"

export const generateMetadata = () =>
  publicMetadata({
    path: "/help",
    title: "Help with your private link, the check and your pages · PersonaAI",
    description: "What to do when you lose your private link, what “Not checked” means, how sentences are checked and where the check fails, and how to take a page down.",
  })

export default function HelpPage() {
  return (
    <PublicPage title="Help" intro="Short answers about your private link, the check and your public pages.">
      <JsonLd data={faqData(HELP_QUESTIONS)} />
      <div className="flex flex-col gap-14">
        {HELP.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h2 className="pb-5 text-3xl">{group.title}</h2>
            {group.questions.map(({ id, question, answer, link }) => (
              <PublicRow key={id} id={id} title={question} level={3}>
                {answer.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {link && (
                  <p>
                    <Link href={link.href} className={`${textLink} inline-flex min-h-11 items-center`}>
                      {link.label}
                    </Link>
                  </p>
                )}
              </PublicRow>
            ))}
          </section>
        ))}
      </div>
    </PublicPage>
  )
}
