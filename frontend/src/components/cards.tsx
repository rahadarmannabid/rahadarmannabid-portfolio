import type { ReactNode } from "react";
import type { Author } from "../types";
import { ArrowIcon, CalendarIcon, QuoteIcon, TeamIcon } from "./icons";
import { OptionalLink } from "./RichText";

export function CoverTile({
  color,
  image,
  title,
  summary,
  open,
  onToggle,
  label,
}: {
  color: string;
  image: string;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <div className="tile" style={{ ["--card-color" as string]: color }}>
      <div className="tile-face">
        {image && <img src={image} alt="" />}
        <div className="tile-shade" />
      </div>
      <div className="tile-copy">
        <strong>{title}</strong>
        <span>{summary}</span>
      </div>
      <div className="tile-notch" aria-hidden="true" />
      <button type="button" className="tile-btn" aria-expanded={open} aria-label={label} onClick={onToggle}>
        <ArrowIcon />
      </button>
    </div>
  );
}

function PdfIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="#E5483B" />
      <path d="M14 2v6h6z" fill="#F7A49B" />
      <path d="M8 13h8M8 17h5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LiveIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" fill="#1E9E55" />
      <path d="M10 8l6 4-6 4z" fill="#FFFFFF" />
    </svg>
  );
}

function CodeIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
      <rect x="2" y="3" width="20" height="18" rx="4" fill="#7C3AED" />
      <path d="M9 9l-3 3 3 3M15 9l3 3-3 3" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ResourceLinks({ pdf, live, source }: { pdf: string; live: string; source: string }) {
  return (
    <p className="resource-links">
      <OptionalLink href={pdf} className="resource pdf">
        <PdfIcon />
        PDF
      </OptionalLink>
      <OptionalLink href={live} className="resource live">
        <LiveIcon />
        Try Live
      </OptionalLink>
      <OptionalLink href={source} className="resource code">
        <CodeIcon />
        Source Code
      </OptionalLink>
    </p>
  );
}

export function AuthorLine({ authors }: { authors: Author[] }) {
  return (
    <p className="authors">
      {authors.map((author, index) => (
        <span key={`${author.name}-${index}`}>
          {index > 0 ? ", " : ""}
          {author.highlight ? <strong>{author.name}</strong> : author.name}
        </span>
      ))}
    </p>
  );
}

export function Team({ authors }: { authors: Author[] }) {
  const shown = authors.filter((author) => author.photo || author.name);
  if (!shown.length) return null;
  return (
    <div className="team">
      <p>
        <TeamIcon />
        Team
      </p>
      <div className="avatars">
        {shown.map((author, index) =>
          author.photo ? <img key={`${author.name}-${index}`} src={author.photo} alt={author.name} title={author.name} /> : null,
        )}
      </div>
    </div>
  );
}

export function Abstract({ color, kicker, text }: { color: string; kicker: string; text: string }) {
  if (!text) return null;
  return (
    <div className="abstract" style={{ ["--card-color" as string]: color }}>
      <div className="abstract-bubble">
        <QuoteIcon color={color} />
        <p className="kicker">{kicker}</p>
        <p>{text}</p>
      </div>
    </div>
  );
}

export function Venue({ text }: { text: string }) {
  return (
    <p className="venue">
      <CalendarIcon />
      {text}
    </p>
  );
}

export function ChipRow({
  label,
  topics,
  active,
  onPick,
}: {
  label: string;
  topics: { slug: string; label: string }[];
  active: string;
  onPick: (slug: string) => void;
}) {
  return (
    <div className="filters" role="group" aria-label={label}>
      <button type="button" className="chip" aria-pressed={active === "all"} onClick={() => onPick("all")}>
        Show All
      </button>
      {topics.map((topic) => (
        <button key={topic.slug} type="button" className="chip" aria-pressed={active === topic.slug} onClick={() => onPick(topic.slug)}>
          {topic.label}
        </button>
      ))}
    </div>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
