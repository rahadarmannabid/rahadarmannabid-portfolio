import type { Recognition } from "../types";
import { Video } from "./Blocks";
import { RichText } from "./RichText";

const VIDEO_LINK = /https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com)\/\S+/;

export function RecognitionGrid({ items }: { items: Recognition[] }) {
  if (!items.length) return <p className="empty">No recognitions match your search.</p>;
  return (
    <div className="recog-grid">
      {items.map((item) => (
        <figure key={item.id}>
          {item.video_embed ? <Video src={item.video_embed} title={item.alt} /> : item.image_path && <img src={item.image_path} alt={item.alt} />}
          <figcaption><RichText text={item.video_embed ? item.caption.replace(VIDEO_LINK, "").trim() : item.caption} /></figcaption>
        </figure>
      ))}
    </div>
  );
}
