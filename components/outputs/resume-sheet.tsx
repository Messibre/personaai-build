import type { ResumeModel } from "@/lib/outputs/resume"
import styles from "./resume-sheet.module.css"

function Bullets({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null
  return (
    <ul>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

/** Same parts and same order as buildResumeHtml. A test compares the words of the two. */
export function ResumeSheet({ model }: { model: ResumeModel }) {
  const contact = [...(model.email ? [{ label: model.email, url: `mailto:${model.email}` }] : []), ...model.links]
  return (
    <article className={styles.sheet} data-print="resume">
      <h1>{model.name}</h1>
      {contact.length > 0 && (
        <p>
          {contact.map((link, index) => (
            <span key={link.url}>
              {index > 0 && " | "}
              <a href={link.url}>{link.label}</a>
            </span>
          ))}
        </p>
      )}
      {model.summary && (
        <section>
          <h2>Summary</h2>
          <p>{model.summary}</p>
        </section>
      )}
      {model.highlights.length > 0 && (
        <section>
          <h2>Highlights</h2>
          <Bullets items={model.highlights} />
        </section>
      )}
      {model.projects.length > 0 && (
        <section>
          <h2>Projects</h2>
          {model.projects.map((project) => (
            <div key={project.projectId} className={styles.item}>
              <h3>{project.url ? <a href={project.url}>{project.name}</a> : project.name}</h3>
              <Bullets items={project.bullets} />
            </div>
          ))}
        </section>
      )}
      {model.experience.length > 0 && (
        <section>
          <h2>Experience</h2>
          {model.experience.map((role, index) => (
            <div key={index} className={styles.item}>
              <h3>
                {role.title}, {role.company}
              </h3>
              {role.dates && <p>{role.dates}</p>}
              <Bullets items={role.bullets} />
            </div>
          ))}
        </section>
      )}
      {model.skills.length > 0 && (
        <section>
          <h2>Skills</h2>
          <p>{model.skills.join(", ")}</p>
        </section>
      )}
      {model.education.length > 0 && (
        <section>
          <h2>Education</h2>
          {model.education.map((item, index) => (
            <div key={index} className={styles.item}>
              <h3>{[item.degree, item.institution].filter(Boolean).join(", ")}</h3>
              {item.dates && <p>{item.dates}</p>}
            </div>
          ))}
        </section>
      )}
    </article>
  )
}
