import type { Metadata, Viewport } from "next"
import { Literata, Schibsted_Grotesk } from "next/font/google"
import { headers } from "next/headers"
import type { ReactNode } from "react"
import { PublicAnalytics } from "@/components/site/public-analytics"
import { ThemeProvider } from "@/components/theme-provider"
import { siteUrl } from "@/lib/seo/site"
import "./globals.css"

const text = Literata({ subsets: ["latin"], variable: "--font-text", style: ["normal", "italic"], display: "swap" })
const label = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-label", display: "swap" })

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "PersonaAI", template: "%s · PersonaAI" },
  description: "Keep your real work in one place, paste a job posting, and get a page, resume and note where every sentence comes from a fact you confirmed.",
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }] },
  // Private by default. A public page has to ask to be found.
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: "#f7f3ea",
  width: "device-width",
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the nonce also makes every page render per request, which a nonce needs.
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return (
    <html lang="en" className={`${text.variable} ${label.variable}`} suppressHydrationWarning>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-3 focus:shadow"
        >
          Skip to the page
        </a>
        <ThemeProvider nonce={nonce}>{children}</ThemeProvider>
        {process.env.NODE_ENV === "production" && <PublicAnalytics />}
      </body>
    </html>
  )
}
