import type { ReactNode } from "react";
import type { Course } from "../types";

function FileIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
      <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="currentColor" opacity="0.95" />
      <path d="M15 2v5h5" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
      <path d="M2 6a2 2 0 0 1 2-2h5l2 2.5h9a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#F59E0B" />
      <path d="M2 10h20v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#FCD34D" />
    </svg>
  );
}

function CourseLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  if (!href) {
    return (
      <span className={className} aria-disabled="true">
        {children}
      </span>
    );
  }
  const external = /^https?:/i.test(href);
  return (
    <a className={className} href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  );
}

export function CourseList({ intro, items }: { intro: string; items: Course[] }) {
  return (
    <div className="stack">
      {intro && <p className="lede">{intro}</p>}
      <ul className="course-list">
        {items.map((item) => (
          <li key={item.id} className="course" style={{ ["--course" as string]: item.color }}>
            <div className="course-badge">
              <strong>{item.code}</strong>
              <span>{item.code_label}</span>
            </div>
            <div className="course-body">
              <h3>{item.name}</h3>
              <p className="pills">
                {item.role && <span className="pill">{item.role}</span>}
                {item.term && <span className="pill plain">{item.term}</span>}
                {item.student_count && <span className="pill plain">{item.student_count}</span>}
              </p>
              {item.description && <p className="desc">{item.description}</p>}
              {item.topics.length > 0 && (
                <p className="topic-row">
                  <span className="kicker">Topics</span>
                  {item.topics.map((topic) => (
                    <span key={topic} className="topic-pill">
                      {topic}
                    </span>
                  ))}
                </p>
              )}
              {item.role_note && (
                <p className="role-note">
                  <strong>My role:</strong> {item.role_note}
                </p>
              )}
              <p className="course-links">
                <CourseLink href={item.syllabus_url} className="syllabus">
                  <FileIcon />
                  Syllabus
                </CourseLink>
                <CourseLink href={item.materials_url} className="materials">
                  <FolderIcon />
                  Course materials
                </CourseLink>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
