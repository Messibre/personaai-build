export interface Question {
  id: string
  question: string
  /** One string per paragraph. Search engines get the same text that the page shows. */
  answer: readonly string[]
  link?: { href: string; label: string }
}

export interface QuestionGroup {
  title: string
  questions: readonly Question[]
}

export const HELP: readonly QuestionGroup[] = [
  {
    title: "Your private link",
    questions: [
      {
        id: "private-link",
        question: "Do I need an account?",
        answer: [
          "No. There is no account and no password. When you start, you get one private link.",
          "The link is like a house key. Anyone who has it can open your work, change it and delete it. Keep it in a password manager or another safe place, and do not share it.",
          "Once you open the link, this browser remembers you for 30 days.",
        ],
      },
      {
        id: "lost-link",
        question: "I lost my private link. Can you send it to me?",
        answer: [
          "No. We do not keep the link itself, so we cannot send it or recover it.",
          "If one of your browsers still opens My work, go to Settings there and make a new link. Do this before the 30 days end.",
          "In Settings you can also download a copy of your work. The copy is for you to read and keep. This site cannot load it back in.",
        ],
        link: { href: "/settings", label: "Open Settings" },
      },
      {
        id: "shared-link",
        question: "Someone else has my link. What now?",
        answer: ["Go to Settings and make a new link. The old link stops working, and every browser that was opened with it is locked out."],
        link: { href: "/settings", label: "Open Settings" },
      },
    ],
  },
  {
    title: "The check",
    questions: [
      {
        id: "confirmed",
        question: "What does “Confirmed by you” mean?",
        answer: ["It means you said the fact is true. We did not verify it, and nobody else did either. Only confirm what you could explain in an interview."],
      },
      {
        id: "how-the-check-works",
        question: "How are sentences checked?",
        answer: [
          "Each written sentence names the facts it is based on. First, fixed rules compare the two. They look for numbers, names, tools and words such as “led” that the facts do not contain.",
          "Then an AI model reads the sentence and its facts, and answers one question: do these facts support this sentence?",
          "A sentence that fails is taken out, and you can see what was taken out and why. If a sentence is one of your facts, word for word, the AI step is not needed.",
        ],
      },
      {
        id: "where-the-check-fails",
        question: "Can the check be wrong?",
        answer: [
          "Yes, in both directions. It can take out a true sentence because it uses a word that is not in your facts. It can also miss a small exaggeration.",
          "Read everything before you send it. It has your name on it.",
        ],
      },
      {
        id: "not-checked",
        question: "What does “Not checked” mean?",
        answer: [
          "You typed a sentence, and the AI check could not run at that moment. The sentence stays in your draft with this mark.",
          "A page with a sentence that was not checked cannot be published. Run the check again later, or use your fact word for word.",
        ],
      },
    ],
  },
  {
    title: "Pages and access",
    questions: [
      {
        id: "take-down",
        question: "How do I take a page down?",
        answer: [
          "Open My pages, choose the page and remove it. If the removal fails, the page says so and you can try again.",
          "Search engines, and people who saved the page, can keep a copy for longer. We cannot remove those copies.",
        ],
        link: { href: "/pages", label: "Open My pages" },
      },
      {
        id: "report",
        question: "A page here is about me, or is false. What can I do?",
        answer: ["Report it. You do not need a private link for that. The owner of this site reads the reports."],
        link: { href: "/report", label: "Report a page" },
      },
      {
        id: "access-code",
        question: "Why am I asked for an access code?",
        answer: ["The owner of this site can limit who uses the parts that cost money. Ask the person who gave you this address. The access code is not your private link."],
      },
      {
        id: "no-github",
        question: "Do I need a GitHub account?",
        answer: ["No. A resume is enough to start. Only the quick fit check needs a GitHub username."],
      },
    ],
  },
]

export const HELP_QUESTIONS: readonly Question[] = HELP.flatMap((group) => group.questions)
