import { useEffect, useState } from "react";
import type { Theme } from "../types";

/** Click an image on the page to see it large, over a blurred, dimmed page. Esc, a click, or × closes it. */
export function ImageZoom({ theme }: { theme?: Theme }) {
  const [image, setImage] = useState<{ src: string; alt: string } | null>(null);
  const enabled = theme?.image_zoom !== false;

  useEffect(() => {
    if (!enabled) return;
    document.body.classList.add("zoom-on");
    function onClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!(target instanceof HTMLImageElement) || !target.closest(".page")) return;
      if (target.closest("a, button, .ai-panel, .ai-rail, .nav-wrap, .leaflet-container")) return; // keep links and controls working
      const box = target.getBoundingClientRect();
      if (box.width < 60 || box.height < 40) return; // icons and small logos
      event.preventDefault();
      setImage({ src: target.currentSrc || target.src, alt: target.alt || "" });
    }
    document.addEventListener("click", onClick);
    return () => {
      document.body.classList.remove("zoom-on");
      document.removeEventListener("click", onClick);
    };
  }, [enabled]);

  useEffect(() => {
    if (!image) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setImage(null);
    document.addEventListener("keydown", onKey);
    document.body.classList.add("zoom-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("zoom-open");
    };
  }, [image]);

  if (!enabled || !image) return null;
  const blur = theme?.image_zoom_blur ?? 8;
  const dim = (theme?.image_zoom_dim ?? 55) / 100;
  return (
    <div
      className="zoom-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={image.alt || "Image"}
      style={{ backdropFilter: `blur(${blur}px)`, WebkitBackdropFilter: `blur(${blur}px)`, background: `rgba(15, 18, 25, ${dim})` }}
      onClick={() => setImage(null)}
    >
      <button type="button" className="zoom-close" aria-label="Close" onClick={() => setImage(null)}>
        ×
      </button>
      <figure className="zoom-figure" onClick={(event) => event.stopPropagation()}>
        <img src={image.src} alt={image.alt} />
        {image.alt && <figcaption>{image.alt}</figcaption>}
      </figure>
    </div>
  );
}
