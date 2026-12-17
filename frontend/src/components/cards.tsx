import type { MouseEvent, ReactNode } from "react";
import type { Author, MediaItem, Site } from "../types";
import { CalendarIcon, TeamIcon } from "./icons";
import { OptionalLink } from "./RichText";

/** A publication or project. Clicking anywhere on it, except its links, opens its popup. */
export function WorkCard({
  id,
  color,
  expandable,
  onToggle,
  children,
}: {
  id: string;
  color: string;
  expandable: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  function onClick(event: MouseEvent<HTMLLIElement>) {
    if ((event.target as Element).closest("a, button, .resource")) return;
    if (window.getSelection()?.toString()) return; // the visitor is selecting text
    event.stopPropagation(); // the popup shows the image large, so the click-to-zoom must not open too
    onToggle();
  }
  return (
    <li className={expandable ? "card expandable" : "card"} id={id} style={{ ["--card-color" as string]: color }} onClick={expandable ? onClick : undefined}>
      {children}
    </li>
  );
}

/** The card's title: a button, so the popup also opens from the keyboard. */
export function CardTitle({ expandable, open, onToggle, children }: { expandable: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <h3>
      {expandable ? (
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={onToggle}>
          {children}
        </button>
      ) : (
        children
      )}
    </h3>
  );
}

/** What the popup shows: the first video (or else the cover) beside the title, and everything else as supplementary materials. */
export function popupMedia(cover: string, media: MediaItem[]): { beside?: MediaItem; more: MediaItem[] } {
  const shown = media.filter((entry) => entry.video_embed || entry.image_path);
  const beside =
    shown.find((entry) => entry.video_embed) ||
    // a cover that is also one of the figures stays with the figures, at full width
    (cover && !shown.some((entry) => entry.image_path === cover) ? { image_path: cover, video_url: "", caption: "" } : undefined);
  return { beside, more: shown.filter((entry) => entry !== beside) };
}

/** YouTube's own still picture of a video. Vimeo and Google Drive have no dependable address for one. */
function videoStill(embed: string) {
  const id = embed.match(/^https:\/\/www\.youtube-nocookie\.com\/embed\/([\w-]+)$/)?.[1];
  return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : "";
}

export function CoverTile({ color, image, title, summary, media }: { color: string; image: string; title: string; summary: string; media: MediaItem[] }) {
  const embed = media.find((entry) => entry.video_embed)?.video_embed;
  const still = image || (embed ? videoStill(embed) : ""); // a picture is shown on its own, without the text over it
  return (
    <div className="tile" style={{ ["--card-color" as string]: color }}>
      <div className="tile-face">
        {still ? (
          <img
            src={still}
            alt=""
            referrerPolicy="no-referrer"
            onLoad={({ currentTarget: picture }) => picture.classList.toggle("wide", picture.naturalWidth > 2 * picture.naturalHeight)}
          />
        ) : (
          <div className="tile-shade" />
        )}
      </div>
      {!still && (
        <div className="tile-copy">
          <strong>{title}</strong>
          <span>{summary}</span>
        </div>
      )}
      {embed && (
        <span className="tile-play" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24">
            <path d="M8 5l11 7-11 7z" fill="currentColor" />
          </svg>
        </span>
      )}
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

export type Face = { name: string; photo: string };

/**
 * The photos of the people on one paper or project: yours from the profile, the others' from the Team tab (which
 * already merges different spellings of a name). People without a photo are left out.
 */
export function teamFaces(site: Site, kind: "papers" | "projects", item: { id: number; authors: Author[] }): Face[] {
  const key = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const order = item.authors.map((author) => key(author.name));
  const place = (name: string) => (order.includes(key(name)) ? order.indexOf(key(name)) : order.length);
  const faces = site.team
    .filter((member) => member.photo_path && member[kind].includes(item.id))
    .map((member) => ({ name: member.name, photo: member.photo_path, place: place(member.name) }));
  const me = item.authors.findIndex((author) => author.highlight || key(author.name) === key(site.profile.name));
  const myPhoto = item.authors[me]?.photo || site.profile.photos[0];
  if (me >= 0 && myPhoto) faces.push({ name: site.profile.name, photo: myPhoto, place: me });
  return faces.sort((a, b) => a.place - b.place);
}

export function Team({ faces }: { faces: Face[] }) {
  if (!faces.length) return null;
  return (
    <div className="team">
      <p>
        <TeamIcon />
        Team
      </p>
      <div className="avatars">
        {faces.map((face) => (
          <img key={face.name} src={face.photo} alt={face.name} title={face.name} loading="lazy" />
        ))}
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
