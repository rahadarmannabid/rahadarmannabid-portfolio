import type { Site, TeamMember } from "../types";
import { paperTags } from "../search";
import { GroupPhotos } from "./GroupPhotos";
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

function Photo({ member }: { member: TeamMember }) {
  const photo = member.photo_path ? (
    <img className="member-photo" src={member.photo_path} alt={`Photo of ${member.name}`} loading="lazy" />
  ) : (
    <span className="member-photo member-initials" style={{ background: colorFor(member.name) }} aria-hidden="true">
      {initials(member.name)}
    </span>
  );
  return member.url ? (
    <a href={member.url} target="_blank" rel="noreferrer" className="member-link" aria-label={`${member.name}'s page`}>
      {photo}
    </a>
  ) : (
    photo
  );
}

function Name({ member }: { member: TeamMember }) {
  return member.url ? (
    <a href={member.url} target="_blank" rel="noreferrer">
      {member.name}
    </a>
  ) : (
    <>{member.name}</>
  );
}

/** A card: the photo across the full width, then name, affiliation, how they are connected to the owner, email, and the shared papers. */
function Member({ member, site, tags, onOpenPaper }: { member: TeamMember; site: Site; tags: Record<number, string[]>; onOpenPaper: (id: number) => void }) {
  const papers = site.publications.filter((item) => member.papers.includes(item.id));
  return (
    <li className="member">
      <Photo member={member} />
      <div className="member-body">
        <p className="member-name"><Name member={member} /></p>
        {member.affiliation && <p className="member-line">{member.affiliation}</p>}
        <p className="member-role">{member.role || (papers.length ? "Co-author" : "Team member")}</p>
        {member.email && (
          <p className="member-line">
            <a href={`mailto:${member.email}`}>{member.email}</a>
          </p>
        )}
        {papers.length > 0 && (
          <p className="member-papers">
            {papers.map((item) => (
              <button key={item.id} type="button" title={item.title} aria-label={`Open the paper: ${item.title}`} onClick={() => onOpenPaper(item.id)}>
                {tags[item.id]?.join(" · ") || item.tile_title || item.title}
              </button>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

/** Co-authors under Collaborators; everyone without a shared paper, and the mentorship entries, under Mentors and Mentees. */
export function TeamTab({ site, query, onOpenPaper }: { site: Site; query: string; onOpenPaper: (id: number) => void }) {
  const team = site.team.filter((member) => !query || [member.name, member.affiliation, member.role, member.email].join(" ").toLowerCase().includes(query));
  const mentees = site.mentorships.filter((item) => !query || [item.name, item.school, item.degree, item.work].join(" ").toLowerCase().includes(query));
  const tags = paperTags(site);
  const coAuthors = team.filter((member) => member.papers.length > 0);
  const others = team.filter((member) => member.papers.length === 0);
  const hasMentorship = site.team.some((member) => member.papers.length === 0) || site.mentorships.length > 0 || !!site.profile.mentorship_intro;
  const grid = (members: TeamMember[]) => (
    <ul className="team-grid">
      {members.map((member) => (
        <Member key={member.person_id ? `p${member.person_id}` : member.name} member={member} site={site} tags={tags} onOpenPaper={onOpenPaper} />
      ))}
    </ul>
  );
  return (
    <div className="stack team-tab">
      {!query && <GroupPhotos items={site.group_photos || []} />}
      <section aria-labelledby="team-heading" className="stack">
        <h2 id="team-heading" className="team-heading">Collaborators</h2>
        {coAuthors.length > 0 ? grid(coAuthors) : <p className="empty">{query ? "No collaborators match your search." : "Co-authors of your publications will appear here."}</p>}
      </section>
      {hasMentorship && (
        <section aria-labelledby="mentorship-heading" className="stack team-mentorship">
          <h2 id="mentorship-heading" className="team-heading">Mentors and Mentees</h2>
          {query && others.length === 0 && mentees.length === 0 && <p className="empty">No mentors or mentees match your search.</p>}
          {others.length > 0 && grid(others)}
          {(mentees.length > 0 || site.profile.mentorship_intro) && <MentorshipList intro={site.profile.mentorship_intro} items={mentees} onOpenPaper={onOpenPaper} />}
        </section>
      )}
    </div>
  );
}
