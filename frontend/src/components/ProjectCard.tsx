import type { Project } from "../types";
import { Abstract, AuthorLine, CoverTile, ResourceLinks, Team, Venue } from "./cards";

export function ProjectCard({ item, open, onToggle }: { item: Project; open: boolean; onToggle: () => void }) {
  return (
    <li className="card" id={`proj-${item.id}`} style={{ ["--card-color" as string]: item.color }}>
      <CoverTile
        color={item.color}
        image={item.cover_path}
        title={item.tile_title || item.title}
        summary={item.summary}
        open={open}
        onToggle={onToggle}
        label={`Show abstract: ${item.title}`}
      />
      <div className="card-main">
        <div className="card-body">
          <h3>
            <button type="button" aria-expanded={open} onClick={onToggle}>
              {item.title}
            </button>
          </h3>
          <AuthorLine authors={item.authors} />
          <Venue text={item.year_label} />
          <ResourceLinks pdf={item.pdf_url} live={item.live_url} source={item.source_url} />
        </div>
        <Team authors={item.authors} />
      </div>
      {open && <Abstract color={item.color} kicker="About this project" text={item.description} />}
    </li>
  );
}
