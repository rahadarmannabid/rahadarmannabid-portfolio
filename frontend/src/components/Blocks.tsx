import type { ReactNode } from "react";
import type { Block, Hobby } from "../types";
import { RichText } from "./RichText";
import { TravelMap, hasPins } from "./TravelMap";

/** Text with blank lines between paragraphs and **bold**. */
export function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n\s*\n/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part, index) => (
          <p key={index}>
            {part.split("\n").map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex > 0 && <br />}
                <RichText text={line} />
              </span>
            ))}
          </p>
        ))}
    </>
  );
}

export function Video({ src, title }: { src: string; title: string }) {
  // Only player addresses made by the server from a YouTube, Vimeo or Google Drive link get here.
  if (!/^https:\/\/((www\.youtube-nocookie\.com\/embed|player\.vimeo\.com\/video)\/[\w-]+|drive\.google\.com\/file\/d\/[\w-]+\/preview)$/.test(src)) return null;
  return (
    <div className="block-video">
      <iframe
        src={src}
        title={title || "Video"}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        allowFullScreen
      />
    </div>
  );
}

function BlockCard({ title, subtitle, body, image, imagePosition, link, linkLabel, video, map }: {
  map?: ReactNode;
  video?: string;
  title: string;
  subtitle?: string;
  body: string;
  image: string;
  imagePosition: "left" | "right" | "top";
  link?: string;
  linkLabel?: string;
}) {
  const card = (
    <article className={`block-card${image ? ` block-image-${imagePosition}` : ""}`}>
      {image && <img className="block-image" src={image} alt={title} loading="lazy" />}
      <div className="block-text">
        {title && <h3 className="block-title">{title}</h3>}
        {subtitle && <p className="block-subtitle">{subtitle}</p>}
        <div className="block-body">
          <Paragraphs text={body} />
        </div>
        {video && <Video src={video} title={title} />}
        {link && (
          <a className="block-link" href={link} target={/^https?:/i.test(link) ? "_blank" : undefined} rel="noreferrer">
            {linkLabel || "Learn more"} →
          </a>
        )}
      </div>
    </article>
  );
  if (!map) return card;
  return (
    <div className="block-with-map">
      {map}
      {card}
    </div>
  );
}

/** Whether a visible block already holds the travel map, so the Hobbies tab doesn't show it twice. */
export function mapInBlock(blocks: Block[], places: Hobby[]) {
  return hasPins(places) && blocks.some((block) => block.show_map && !block.hidden);
}

/** The owner's own content blocks for one place on the page. */
export function Blocks({ blocks, placement, position, places = [] }: { blocks: Block[]; places?: Hobby[]; placement: string; position?: "top" | "bottom" }) {
  const here = blocks.filter((block) => !block.hidden && block.placement === placement && (placement === "after_about" || block.position === position));
  if (!here.length) return null;
  return (
    <div className="blocks">
      {here.map((block) => (
        <BlockCard
          key={block.id}
          title={block.title}
          body={block.body}
          image={block.image_path}
          imagePosition={block.image_position}
          link={block.link_url}
          linkLabel={block.link_label}
          video={block.video_embed}
          map={block.show_map && hasPins(places) ? <TravelMap intro="" places={places} /> : undefined}
        />
      ))}
    </div>
  );
}

/** The Hobbies tab as stacked cards: one per hobby, with its photo and story. */
export function HobbyBlocks({ places }: { places: Hobby[] }) {
  if (!places.length) return <p className="empty">No hobbies yet.</p>;
  return (
    <div className="blocks">
      {places.map((place, index) => (
        <BlockCard
          key={place.id}
          title={place.hobby || place.place_name}
          subtitle={[place.place_name, place.city_label && !place.place_name.toLowerCase().includes(place.city_label.toLowerCase()) ? place.city_label : ""]
            .filter((part) => part && part !== place.hobby)
            .join(" · ")}
          body={place.caption}
          image={place.photo_path}
          imagePosition={index % 2 ? "right" : "left"}
        />
      ))}
    </div>
  );
}
