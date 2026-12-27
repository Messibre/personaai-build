import type { Link, PageContent, Role } from "./content"
import { html, type Html } from "./escape"

/** Building blocks shared by all templates. A block with no content renders nothing, heading included. */
function section(id: string, title: string, body: Html): Html {
  return html`<section id="${id}" class="section"><h2>${title}</h2><div class="content">${body}</div></section>
`
}

function outbound({ href, label }: Link, about?: string): Html {
  return html`<a href="${href}" rel="noopener"${about ? html` aria-label="${`${label}: ${about}`}"` : ""}>${label}</a>`
}

export function name(page: PageContent): Html {
  // Long names step down in size, so they rarely need to break inside a word.
  const longest = Math.max(...page.name.split(/\s+/).map((word) => word.length))
  return html`<h1 class="${longest > 10 || page.name.length > 24 ? "name long" : "name"}">${page.name}</h1>`
}

export function tagline(page: PageContent): Html | null {
  return page.tagline ? html`<p class="tagline">${page.tagline}</p>` : null
}

/** The initials sit behind the picture and show only when it does not load. */
export function photo(page: PageContent): Html | null {
  if (!page.photo) return null
  const initials = page.name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]?.toUpperCase() ?? "").join("")
  return html`<span class="photo" aria-hidden="true">${initials}<img src="${page.photo}" alt="" width="230" height="230"></span>`
}

export function about(page: PageContent): Html | null {
  return page.about ? section("about", "About", html`<p class="prose">${page.about}</p>`) : null
}

export function projects(page: PageContent): Html | null {
  if (!page.projects.length) return null
  return section("projects", "Projects", html`<div class="projects">${page.projects.map((project) => html`<article class="project"><h3>${project.name}</h3>${
    project.text ? html`<p>${project.text}</p>` : ""}${
    project.language || project.link ? html`<p class="meta">${project.language ? html`<span>${project.language}</span>` : ""}${project.link ? outbound(project.link, project.name) : ""}</p>` : ""}</article>`)}</div>`)
}

export function skills(page: PageContent): Html | null {
  return page.skills.length ? section("skills", "Skills", html`<ul class="skills" role="list">${page.skills.map((skill) => html`<li>${skill}</li>`)}</ul>`) : null
}

function roleList(roles: Role[]): Html {
  return html`<div class="roles">${roles.map((role) => html`<article class="role">${
    role.title ? html`<h3>${role.title}</h3>` : ""}${
    role.detail ? html`<p class="detail">${role.detail}</p>` : ""}${
    role.facts.length ? html`<ul>${role.facts.map((fact) => html`<li>${fact}</li>`)}</ul>` : ""}</article>`)}</div>`
}

export function experience(page: PageContent): Html | null {
  if (!page.roles.length && !page.summary) return null
  return section("experience", "Experience", html`${page.summary ? html`<p class="prose">${page.summary}</p>` : ""}${page.roles.length ? roleList(page.roles) : ""}`)
}

export function education(page: PageContent): Html | null {
  return page.education.length ? section("education", "Education", roleList(page.education)) : null
}

export function contact(page: PageContent): Html | null {
  return page.contact.length ? section("contact", "Contact", contactLinks(page)) : null
}

/** The same links without a heading, for templates that show them beside the name. */
export function contactLinks(page: PageContent): Html {
  return page.contact.length ? html`<ul class="contact" role="list">${page.contact.map((item) => html`<li>${outbound(item)}</li>`)}</ul>` : html``
}

/** Links only to blocks that are on the page. The button waits for the script, since it does nothing without it. */
export function bar(blocks: (Html | null)[]): Html {
  const ids = blocks.flatMap((block) => (block ? (/<section id="([a-z]+)"/.exec(block.markup)?.[1] ?? []) : []))
  return html`<nav class="bar" aria-label="Page">${
    ids.length > 1 ? html`<ul role="list">${ids.map((id) => html`<li><a href="#${id}">${id[0].toUpperCase() + id.slice(1)}</a></li>`)}</ul>` : ""
  }<button type="button" class="mode" aria-label="Switch between light and dark" hidden><span></span></button></nav>
`
}
