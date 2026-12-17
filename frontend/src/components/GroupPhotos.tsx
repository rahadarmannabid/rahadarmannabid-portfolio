import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { GroupPhoto } from "../types";

/** Group photos as figures, one at a time, each with its caption over the bottom of the photo. Swipe, the arrows, the dots or the arrow keys move between them. */
export function GroupPhotos({ items }: { items: GroupPhoto[] }) {
  const photos = items.filter((item) => item.image_path);
  const track = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(0);
  if (!photos.length) return null;
  const many = photos.length > 1;
  const current = Math.min(scrolled, photos.length - 1);

  function go(index: number) {
    const node = track.current;
    if (!node) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollTo({ left: ((index + photos.length) % photos.length) * node.clientWidth, behavior: still ? "auto" : "smooth" });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!many || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    go(current + (event.key === "ArrowRight" ? 1 : -1));
  }

  return (
    <section className="figures" aria-roledescription="carousel" aria-label="Group photos" onKeyDown={onKeyDown}>
      <div
        className="figures-track"
        ref={track}
        tabIndex={many ? 0 : undefined}
        onScroll={(event) => setScrolled(Math.round(event.currentTarget.scrollLeft / (event.currentTarget.clientWidth || 1)))}
      >
        {photos.map((item, index) => (
          <figure key={item.id} className="figures-slide" aria-label={`${index + 1} of ${photos.length}`} aria-hidden={index !== current}>
            <img src={item.image_path} alt={item.alt || item.title || "Group photo"} style={{ objectPosition: `center ${item.focus_y}%` }} />
            {(item.title || item.description) && (
              <figcaption>
                {item.title && <strong>{item.title}</strong>} {item.description}
              </figcaption>
            )}
          </figure>
        ))}
      </div>
      {many && (
        <div className="figures-nav">
          <button type="button" className="figures-arrow" aria-label="Previous photo" onClick={() => go(current - 1)}>‹</button>
          <div className="dots">
            {photos.map((item, index) => (
              <button key={item.id} type="button" className="dot" aria-label={`Show photo ${index + 1}`} aria-pressed={index === current} onClick={() => go(index)}>
                <span style={{ width: index === current ? 20 : 8, background: index === current ? "var(--accent)" : "#C9CDD4" }} />
              </button>
            ))}
          </div>
          <button type="button" className="figures-arrow" aria-label="Next photo" onClick={() => go(current + 1)}>›</button>
        </div>
      )}
    </section>
  );
}
