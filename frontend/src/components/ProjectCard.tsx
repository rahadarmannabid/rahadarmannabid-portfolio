import type { Project } from "../types";
import { AuthorLine, CardTitle, CoverTile, type Face, popupMedia, ResourceLinks, Team, Venue, WorkCard } from "./cards";
import { WorkDialog } from "./WorkDialog";

export function ProjectCard({ item, faces, open, onToggle }: { item: Project; faces: Face[]; open: boolean; onToggle: () => void }) {
  const { beside, more } = popupMedia(item.cover_path, item.media);
  const expandable = !!item.description.trim() || !!beside || more.length > 0;
  const links = <ResourceLinks pdf={item.pdf_url} live={item.live_url} source={item.source_url} />;
  return (
    <WorkCard id={`proj-${item.id}`} color={item.color} expandable={expandable} onToggle={onToggle}>
      <CoverTile
        color={item.color}
        image={item.cover_path}
        title={item.tile_title || item.title}
        summary={item.summary}
        media={item.media}
      />
      <div className="card-main">
        <div className="card-body">
          <CardTitle expandable={expandable} open={open} onToggle={onToggle}>
            {item.title}
          </CardTitle>
          <AuthorLine authors={item.authors} />
          <Venue text={item.year_label} />
          {links}
        </div>
        <Team faces={faces} />
      </div>
      {open && expandable && (
        <WorkDialog
          color={item.color}
          title={item.title}
          heading={item.title}
          authors={item.authors}
          venue={item.year_label}
          links={links}
          kicker="About this project"
          text={item.description}
          beside={beside}
          more={more}
          onClose={onToggle}
        />
      )}
    </WorkCard>
  );
}
