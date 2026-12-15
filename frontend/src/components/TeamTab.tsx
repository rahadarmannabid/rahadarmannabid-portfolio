import type { Site, TeamMember } from "../types";
import { MentorshipList } from "./MentorshipList";

const AVATAR_COLORS = ["#2F6FED", "#14B8A6", "#8B5CF6", "#F08C1A", "#EC4899", "#0EA5E9", "#E5483B", "#16A34A"];

function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s-]/gu, " ").split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function colorFor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function Member({ member, site, onOpenPaper }: { member: TeamMember; site: Site; onOpenPaper: (id: number) => void }) {
  const titles = member.papers.map((id) => site.publications.find((item) => item.id === id)?.title).filter(Boolean) as string[];
  const shared = member.papers.length + member.projects.length;
  const photo = member.photo_path ? (
    <img className="member-photo" src={member.photo_path} alt={`Photo of ${member.name}`} loading="lazy" />
  ) : (
    <span className="member-photo member-initials" style={{ background: colorFor(member.name) }} aria-hidden="true">
      {initials(member.name)}
    </span>
  );
  return (
    <li className="member">
      {member.url ? (
        <a href={member.url} target="_blank" rel="noreferrer" className="member-link" aria-label={`${member.name}'s page`}>
          {photo}
        </a>
      ) : (
        photo
      )}
      <p className="member-name">
        {member.url ? (
          <a href={member.url} target="_blank" rel="noreferrer">
            {member.name}
          </a>
        ) : (
          member.name
        )}
      </p>
      {member.affiliation && <p className="member-affiliation">{member.affiliation}</p>}
      <p className="member-role">{member.role || (member.papers.length ? "Co-author" : "Team member")}</p>
      {shared > 0 && (
        <button
          type="button"
          className="member-papers"
          title={titles.join("\n")}
          onClick={() => member.papers[0] !== undefined && onOpenPaper(member.papers[0])}
          disabled={!member.papers.length}
        >
          {member.papers.length > 0 && `${member.papers.length} paper${member.papers.length === 1 ? "" : "s"}`}
          {member.papers.length > 0 && member.projects.length > 0 && " · "}
          {member.projects.length > 0 && `${member.projects.length} project${member.projects.length === 1 ? "" : "s"}`}
        </button>
      )}
    </li>
  );
}

/** Everyone the owner has published or built things with (found automatically in the author lists), then the people they mentored. */
export function TeamTab({ site, query, onOpenPaper }: { site: Site; query: string; onOpenPaper: (id: number) => void }) {
  const team = site.team.filter((member) => !query || [member.name, member.affiliation, member.role].join(" ").toLowerCase().includes(query));
  const mentees = site.mentorships.filter((item) => !query || [item.name, item.school, item.degree, item.work].join(" ").toLowerCase().includes(query));
  return (
    <div className="stack team-tab">
      <section aria-labelledby="team-heading" className="stack">
        <h2 id="team-heading" className="team-heading">Collaborators</h2>
        {team.length === 0 ? (
          <p className="empty">{query ? "No one on the team matches your search." : "Co-authors of your publications will appear here."}</p>
        ) : (
          <ul className="team-grid">
            {team.map((member) => (
              <Member key={member.person_id ? `p${member.person_id}` : member.name} member={member} site={site} onOpenPaper={onOpenPaper} />
            ))}
          </ul>
        )}
      </section>
      {(site.mentorships.length > 0 || site.profile.mentorship_intro) && (
        <section aria-labelledby="mentorship-heading" className="stack team-mentorship">
          <h2 id="mentorship-heading" className="team-heading">Mentorship</h2>
          {mentees.length === 0 && query ? (
            <p className="empty">No mentees match your search.</p>
          ) : (
            <MentorshipList intro={site.profile.mentorship_intro} items={mentees} onOpenPaper={onOpenPaper} />
          )}
        </section>
      )}
    </div>
  );
}
