import type { Recognition } from "../types";
import { RichText } from "./RichText";

export function RecognitionGrid({ items }: { items: Recognition[] }) {
  if (!items.length) return <p className="empty">No recognitions match your search.</p>;
  return (
    <div className="recog-grid">
      {items.map((item) => (
        <figure key={item.id}>
          {item.image_path && <img src={item.image_path} alt={item.alt} />}
          <figcaption><RichText text={item.caption} /></figcaption>
        </figure>
      ))}
    </div>
  );
}
