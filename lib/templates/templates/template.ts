import type { PageContent } from "../shared/content"
import type { Html } from "../shared/escape"
import type { Theme } from "../shared/theme"

export interface Template {
  theme: Theme
  /** Constant CSS, added after the shared rules. */
  css: string
  /** Everything between the skip link and the footer. Holds one <main id="main-content"> and one h1. */
  body: (page: PageContent) => Html
}
