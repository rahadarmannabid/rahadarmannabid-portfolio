import type { Site, TabId } from "../types";
import { matchCounts, paperTags, projectText, publicationText, recognitionText } from "../search";
import { CourseList } from "./CourseList";
import { HobbyMap } from "./HobbyMap";
import { TeamTab } from "./TeamTab";
import { Blocks, HobbyBlocks, mapInBlock } from "./Blocks";
import { TravelMap, hasPins } from "./TravelMap";
import { ProjectCard } from "./ProjectCard";
import { PublicationCard } from "./PublicationCard";
import { RecognitionGrid } from "./RecognitionGrid";
import { ChipRow, teamFaces } from "./cards";

export const TABS: { id: TabId; label: string }[] = [
  { id: "pubs", label: "Publications" },
  { id: "recog", label: "Recognitions" },
  { id: "proj", label: "Projects" },
  { id: "team", label: "Team" },
  { id: "course", label: "Courses" },
  { id: "hobby", label: "Hobbies" },
];

function Icon({ id }: { id: TabId }) {
  if (id === "pubs") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="#2F6FED" />
        <path d="M14 2v6h6z" fill="#A9C4FA" />
        <path d="M8 13h8M8 17h5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "recog") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
        <path d="M8 13l-2 9 6-3 6 3-2-9z" fill="#E5483B" />
        <circle cx="12" cy="9" r="7" fill="#F5B301" />
        <path d="M12 5.5l1.1 2.2 2.4.4-1.7 1.7.4 2.4-2.2-1.1-2.2 1.1.4-2.4-1.7-1.7 2.4-.4z" fill="#FFFFFF" />
      </svg>
    );
  }
  if (id === "proj") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
        <path d="M2 6a2 2 0 0 1 2-2h5l2 2.5h9a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#F08C1A" />
        <path d="M2 10h20v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#F9B04D" />
      </svg>
    );
  }
  if (id === "team") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
        <circle cx="8" cy="8" r="3.5" fill="#14B8A6" />
        <path d="M1.5 20c.6-4 3.2-6.5 6.5-6.5s5.9 2.5 6.5 6.5z" fill="#14B8A6" />
        <circle cx="17" cy="7" r="3" fill="#8B5CF6" />
        <path d="M13 19.5c.7-3.4 2.4-5.5 4.6-5.5 2.9 0 4.6 2.3 5 5.5z" fill="#8B5CF6" />
      </svg>
    );
  }
  if (id === "course") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
        <rect x="2" y="3" width="20" height="14" rx="2" fill="#0EA5E9" />
        <path d="M6 8h7M6 12h5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        <path d="M16 9l3 2-3 2z" fill="#FDE68A" />
        <path d="M8 21l4-4 4 4" fill="none" stroke="#0369A1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
      <path d="M12 21s-8.5-5-8.5-11.2A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 3.2C20.5 16 12 21 12 21z" fill="#EC4899" />
      <path d="M8 9.5a2 2 0 0 1 2-2" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function WorkTabs({
  site,
  tab,
  setTab,
  query,
  topic,
  setTopic,
  projTopic,
  setProjTopic,
  open,
  toggle,
  onOpenPaper,
  tabs = TABS,
}: {
  site: Site;
  tab: TabId;
  setTab: (tab: TabId) => void;
  query: string;
  topic: string;
  setTopic: (topic: string) => void;
  projTopic: string;
  setProjTopic: (topic: string) => void;
  open: Record<string, boolean>;
  toggle: (key: string) => void;
  onOpenPaper: (id: number) => void;
  tabs?: { id: TabId; label: string }[];
}) {
  const q = query.trim().toLowerCase();
  const counts = matchCounts(site, query);
  const tags = paperTags(site);
  const pubs = site.publications.filter(
    (item) => (topic === "all" || item.topic_slugs.includes(topic)) && publicationText(item, site.topics, tags[item.id]).toLowerCase().includes(q),
  );
  const projects = site.projects.filter(
    (item) => (projTopic === "all" || item.topic_slugs.includes(projTopic)) && projectText(item, site.topics).toLowerCase().includes(q),
  );
  const recognitions = site.recognitions.filter((item) => recognitionText(item).toLowerCase().includes(q));

  return (
    <section aria-label="Work" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div className="tabs">
        {tabs.map((item) => {
          const count = item.id === "pubs" ? counts.pubs : item.id === "proj" ? counts.proj : item.id === "recog" ? counts.recog : null;
          return (
            <button key={item.id} type="button" className="tab" aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
              <Icon id={item.id} />
              {item.label}
              {q && count !== null && <span className={count > 0 ? "count on" : "count"}>{count}</span>}
            </button>
          );
        })}
      </div>

      <Blocks blocks={site.blocks || []} placement={tab} position="top" places={site.hobbies} />

      {tab === "pubs" && (
        <>
          <ChipRow label="Filter publications by topic" topics={site.topics} active={topic} onPick={setTopic} />
          {pubs.length === 0 ? (
            <p className="empty">No publications match your search or topic yet.</p>
          ) : (
            <ol className="cards">
              {pubs.map((item) => (
                <PublicationCard key={item.id} item={item} tags={tags[item.id]} faces={teamFaces(site, "papers", item)} open={!!open[`pub-${item.id}`]} onToggle={() => toggle(`pub-${item.id}`)} />
              ))}
            </ol>
          )}
        </>
      )}

      {tab === "proj" && (
        <>
          <ChipRow label="Filter projects by topic" topics={site.topics} active={projTopic} onPick={setProjTopic} />
          {projects.length === 0 ? (
            <p className="empty">No projects match your search or topic yet.</p>
          ) : (
            <ol className="cards">
              {projects.map((item) => (
                <ProjectCard key={item.id} item={item} faces={teamFaces(site, "projects", item)} open={!!open[`proj-${item.id}`]} onToggle={() => toggle(`proj-${item.id}`)} />
              ))}
            </ol>
          )}
        </>
      )}

      {tab === "recog" && <RecognitionGrid items={recognitions} />}
      {tab === "team" && <TeamTab site={site} query={q} onOpenPaper={onOpenPaper} />}
      {tab === "course" && <CourseList intro={site.profile.courses_intro} items={site.courses} />}
      {tab === "hobby" && (site.theme?.hobbies_layout || "map") !== "blocks" && !mapInBlock(site.blocks || [], site.hobbies) && (
        hasPins(site.hobbies) ? (
          <TravelMap intro={site.profile.hobbies_intro} places={site.hobbies} />
        ) : (
          <HobbyMap intro={site.profile.hobbies_intro} mapImage={site.profile.map_image_path} places={site.hobbies} />
        )
      )}
      {tab === "hobby" && site.theme?.hobbies_layout === "blocks" && site.profile.hobbies_intro && <p className="lede">{site.profile.hobbies_intro}</p>}
      {tab === "hobby" && (site.theme?.hobbies_layout === "blocks" || site.theme?.hobbies_layout === "both") && <HobbyBlocks places={site.hobbies} />}

      <Blocks blocks={site.blocks || []} placement={tab} position="bottom" places={site.hobbies} />
    </section>
  );
}
