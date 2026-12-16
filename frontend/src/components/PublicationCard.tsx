import type { Publication } from "../types";
import { AuthorLine, CardTitle, CoverTile, type Face, popupMedia, ResourceLinks, Team, Venue, WorkCard } from "./cards";
import { WorkDialog } from "./WorkDialog";

export function PublicationCard({ item, tags = [], faces, open, onToggle }: { item: Publication; tags?: string[]; faces: Face[]; open: boolean; onToggle: () => void }) {
  const { beside, more } = popupMedia(item.cover_path, item.media);
  const expandable = !!item.abstract.trim() || !!beside || more.length > 0;
  const links = <ResourceLinks pdf={item.pdf_url} live={item.live_url} source={item.source_url} />;
  const heading = (
    <>
      {tags.map((tag) => (
        <span key={tag}>
          <span className="paper-code">{tag}</span>{" "}
        </span>
      ))}
      {item.title}
    </>
  );
  return (
    <WorkCard id={`pub-${item.id}`} color={item.color} expandable={expandable} onToggle={onToggle}>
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
            {heading}
          </CardTitle>
          <AuthorLine authors={item.authors} />
          <Venue text={item.venue} />
          {links}
        </div>
        <Team faces={faces} />
      </div>
      {open && expandable && (
        <WorkDialog
          color={item.color}
          title={item.title}
          heading={heading}
          authors={item.authors}
          venue={item.venue}
          links={links}
          kicker="Abstract"
          text={item.abstract}
          beside={beside}
          more={more}
          onClose={onToggle}
        />
      )}
    </WorkCard>
  );
}
