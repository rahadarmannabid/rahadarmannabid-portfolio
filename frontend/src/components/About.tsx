import { paperTags } from "../search";
import type { Site } from "../types";
import { AboutIcon } from "./icons";
import { RichText } from "./RichText";

/** **Bold** works in the text, and a paper's tag in brackets, such as [CC1], becomes a link to that paper. */
export function About({ site, onOpenPaper }: { site: Site; onOpenPaper: (id: number) => void }) {
  const tags = paperTags(site);
  const paperFor = (tag: string) => site.publications.find((item) => tags[item.id]?.includes(tag));
  return (
    <section className="about" aria-labelledby="about-h">
      <h2 id="about-h">
        <AboutIcon />
        About Me
      </h2>
      {site.profile.about.map((paragraph, index) => (
        <p key={index}>
          {paragraph.split(/(\[[A-Za-z]+\d+\])/).map((part, partIndex) => {
            const tag = part.match(/^\[(\w+)\]$/)?.[1];
            const paper = tag && paperFor(tag);
            if (!paper) return <RichText key={partIndex} text={part} />;
            return (
              <button key={partIndex} type="button" className="paper-ref" style={{ color: paper.color }} title={paper.title} onClick={() => onOpenPaper(paper.id)}>
                {part}
              </button>
            );
          })}
        </p>
      ))}
    </section>
  );
}
