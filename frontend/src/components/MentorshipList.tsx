import type { Mentorship } from "../types";

export function MentorshipList({
  intro,
  items,
  onOpenPaper,
}: {
  intro: string;
  items: Mentorship[];
  onOpenPaper: (id: number) => void;
}) {
  return (
    <div className="stack">
      {intro && <p className="lede">{intro}</p>}
      <ul className="people">
        {items.map((item) => (
          <li key={item.id} className="person">
            {item.photo_path && <img src={item.photo_path} alt="" />}
            <div>
              <p className="who">
                <strong>{item.name}</strong>
                {item.year ? ` · ${item.year}` : ""}
                {item.degree ? ` · ${item.degree}` : ""}
                {item.school ? ` · ${item.school}` : ""}
              </p>
              {item.work && <p className="work">{item.work}</p>}
              {item.papers.length > 0 && (
                <p className="papers">
                  Research Papers
                  {item.papers.map((paper) => (
                    <button key={`${paper.publication_id}-${paper.label}`} type="button" className="paper-jump" onClick={() => onOpenPaper(paper.publication_id)}>
                      {paper.label || "Paper"}
                    </button>
                  ))}
                </p>
              )}
              {item.outcome && <p className="outcome">{item.outcome}</p>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
