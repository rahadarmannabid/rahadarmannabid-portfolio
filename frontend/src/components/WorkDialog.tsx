import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Author, MediaItem } from "../types";
import { Video } from "./Blocks";
import { AuthorLine, Venue } from "./cards";

/** The popup of a publication or project: the title beside the first video or the cover, then the abstract across the full width, then the figures as supplementary materials. Esc, × or a click outside closes it. */
export function WorkDialog({
  color,
  title,
  heading,
  authors,
  venue,
  links,
  kicker,
  text,
  beside,
  more,
  onClose,
}: {
  color: string;
  title: string;
  heading: ReactNode;
  authors: Author[];
  venue: string;
  links: ReactNode;
  kicker: string;
  text: string;
  beside?: MediaItem;
  more: MediaItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    document.body.classList.add("zoom-open"); // the page behind does not scroll
    return () => document.body.classList.remove("zoom-open");
  }, []);

  const [wide, setWide] = useState<Record<number, boolean>>({}); // very wide figures get a row of their own
  const figure = (entry: MediaItem, key: number) => (
    <figure key={key} className={wide[key] ? "wide" : undefined}>
      {entry.video_embed ? (
        <Video src={entry.video_embed} title={entry.caption || title} />
      ) : (
        <a href={entry.image_path} target="_blank" rel="noreferrer" title="Open full size">
          <img
            src={entry.image_path}
            alt={entry.caption || "Figure"}
            onLoad={({ currentTarget: image }) => image.naturalWidth > 2 * image.naturalHeight && setWide((current) => ({ ...current, [key]: true }))}
          />
        </a>
      )}
      {entry.caption && <figcaption>{entry.caption}</figcaption>}
    </figure>
  );

  function onClick(event: MouseEvent<HTMLDialogElement>) {
    event.stopPropagation(); // the popup sits inside the card, which would open again
    if (event.target === ref.current && !window.getSelection()?.toString()) ref.current.close();
  }

  return (
    <dialog ref={ref} className={`work-dialog${beside ? "" : more.length ? " no-side" : " text-only"}`} style={{ ["--card-color" as string]: color }} aria-label={title} onClick={onClick} onClose={onClose}>
      <button type="button" className="work-close" aria-label="Close" onClick={() => ref.current?.close()}>
        ×
      </button>
      <div className="work-dialog-body">
        <div className="work-text">
          <h2>{heading}</h2>
          <AuthorLine authors={authors} />
          <Venue text={venue} />
          {links}
        </div>
        {beside && <div className="work-media">{figure(beside, 0)}</div>}
        {text.trim() && (
          <div className="work-abstract">
            <p className="kicker">{kicker}</p>
            <p className="work-abstract-text">{text}</p>
          </div>
        )}
        {more.length > 0 && (
          <div className="work-more">
            <p className="kicker">Supplementary materials</p>
            {more.map((entry, index) => figure(entry, index + 1))}
          </div>
        )}
      </div>
    </dialog>
  );
}
