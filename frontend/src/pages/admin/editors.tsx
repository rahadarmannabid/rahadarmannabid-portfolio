import { FormEvent, ReactNode, useState } from "react";
import { api, uploadFile } from "../../api";
import type { Author, Block, Course, GroupPhoto, Hobby, MediaItem, Mentorship, Person, NewsItem, PaperLink, Profile, Project, Publication, Recognition, Site, SocialLink, Topic } from "../../types";

type Reload = () => Promise<void>;

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={wide ? "field wide" : "field"}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function ImageField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      {value && <img className="preview" src={value} alt="" />}
      <input
        type="file"
        accept="image/*,.svg,.gif,.pdf"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          onChange(await uploadFile(file));
        }}
      />
      {value && (
        <button type="button" className="ghost" onClick={() => onChange("")}>
          Remove
        </button>
      )}
    </Field>
  );
}

function useForm(reload: Reload) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function run(task: () => Promise<void>) {
    setPending(true);
    setError("");
    try {
      await task();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }
  return { error, pending, run };
}

function Status({ error, pending }: { error: string; pending: boolean }) {
  return (
    <>
      {error && <p className="error">{error}</p>}
      {pending && <p className="hint">Saving…</p>}
    </>
  );
}

function AuthorsFields({ authors, onChange }: { authors: Author[]; onChange: (authors: Author[]) => void }) {
  function update(index: number, patch: Partial<Author>) {
    onChange(authors.map((author, itemIndex) => (itemIndex === index ? { ...author, ...patch } : author)));
  }
  return (
    <div className="stack">
      <span className="hint">Authors. Mark the name that should be bold.</span>
      {authors.map((author, index) => (
        <div key={index} className="grid-2">
          <Field label="Name">
            <input value={author.name} onChange={(event) => update(index, { name: event.target.value })} />
          </Field>
          <ImageField label="Photo" value={author.photo} onChange={(photo) => update(index, { photo })} />
          <label className="field checks">
            <input type="checkbox" checked={author.highlight} onChange={(event) => update(index, { highlight: event.target.checked })} />
            Highlight name
          </label>
          <button type="button" className="danger" onClick={() => onChange(authors.filter((_, itemIndex) => itemIndex !== index))}>
            Remove author
          </button>
        </div>
      ))}
      <button type="button" className="ghost" onClick={() => onChange([...authors, { name: "", photo: "", highlight: false }])}>
        Add author
      </button>
    </div>
  );
}

function MediaFields({ media, onChange }: { media: MediaItem[]; onChange: (media: MediaItem[]) => void }) {
  function update(index: number, patch: Partial<MediaItem>) {
    onChange(media.map((entry, itemIndex) => (itemIndex === index ? { ...entry, ...patch } : entry)));
  }
  return (
    <div className="stack">
      <span className="hint">Shown in the popup that opens when a visitor clicks the card: the first video (or else the cover) beside the title, the rest under Supplementary materials. The first video also gives the card's tile its picture, unless there is a cover. If an entry has both, the video is shown.</span>
      {media.map((entry, index) => (
        <div key={index} className="grid-2">
          <ImageField label="Figure" value={entry.image_path} onChange={(image_path) => update(index, { image_path })} />
          <Field label="Or a YouTube, Vimeo or Google Drive video link">
            <input value={entry.video_url} placeholder="https://www.youtube.com/watch?v=…" onChange={(event) => update(index, { video_url: event.target.value })} />
          </Field>
          <Field label="Caption" wide>
            <input value={entry.caption} onChange={(event) => update(index, { caption: event.target.value })} />
          </Field>
          <span className="actions">
            <button type="button" className="ghost" disabled={index === 0} onClick={() => onChange(move(media, index, -1))}>
              Up
            </button>
            <button type="button" className="danger" onClick={() => onChange(media.filter((_, itemIndex) => itemIndex !== index))}>
              Remove
            </button>
          </span>
        </div>
      ))}
      <button type="button" className="ghost" onClick={() => onChange([...media, { image_path: "", video_url: "", caption: "" }])}>
        Add figure or video
      </button>
    </div>
  );
}

function TopicChecks({ topics, selected, onChange }: { topics: Topic[]; selected: string[]; onChange: (slugs: string[]) => void }) {
  return (
    <div className="checks">
      {topics.map((topic) => (
        <label key={topic.id}>
          <input
            type="checkbox"
            checked={selected.includes(topic.slug)}
            onChange={(event) =>
              onChange(event.target.checked ? [...selected, topic.slug] : selected.filter((slug) => slug !== topic.slug))
            }
          />
          {topic.label}
        </label>
      ))}
    </div>
  );
}

export function ProfileEditor({ site, reload }: { site: Site; reload: Reload }) {
  const [profile, setProfile] = useState<Profile>(site.profile);
  const [links, setLinks] = useState<SocialLink[]>(site.social_links);
  const { error, pending, run } = useForm(reload);
  const set = (patch: Partial<Profile>) => setProfile((current) => ({ ...current, ...patch }));

  async function save(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      await api("/api/admin/profile", {
        method: "PUT",
        body: JSON.stringify({
          ...profile,
          about: profile.about.map((line) => line.trim()).filter(Boolean),
          social_links: links.map(({ label, url, icon_path }) => ({ label, url, icon_path })),
        }),
      });
    });
  }

  return (
    <form className="panel" onSubmit={save}>
      <div className="grid-2">
        <Field label="Name">
          <input value={profile.name} onChange={(event) => set({ name: event.target.value })} />
        </Field>
        <Field label="Site title">
          <input value={profile.site_title} onChange={(event) => set({ site_title: event.target.value })} />
        </Field>
        <Field label="Role">
          <input value={profile.role} onChange={(event) => set({ role: event.target.value })} />
        </Field>
        <Field label="Location">
          <input value={profile.location} onChange={(event) => set({ location: event.target.value })} />
        </Field>
        <Field label="Email">
          <input value={profile.email} onChange={(event) => set({ email: event.target.value })} />
        </Field>
        <Field label="Calendly link">
          <input value={profile.calendly_url} placeholder="https://calendly.com/…" onChange={(event) => set({ calendly_url: event.target.value })} />
        </Field>
        <Field label="Accent">
          <select value={profile.accent_mode} onChange={(event) => set({ accent_mode: event.target.value })}>
            <option value="random">Random each visit</option>
            <option value="fixed">Pinned color</option>
          </select>
        </Field>
        <Field label="Pinned color">
          <input type="color" value={profile.accent_color || "#A8326B"} onChange={(event) => set({ accent_color: event.target.value })} />
        </Field>
      </div>
      <Field label="About (one paragraph per line; **bold** works, and [CC1] links to that paper)" wide>
        <textarea rows={6} value={profile.about.join("\n")} onChange={(event) => set({ about: event.target.value.split("\n") })} />
      </Field>
      <Field label="Contact text. Wrap words in **asterisks** to make them bold." wide>
        <textarea rows={3} value={profile.contact_blurb} onChange={(event) => set({ contact_blurb: event.target.value })} />
      </Field>
      <div className="grid-2">
        <Field label="Mentorship intro">
          <input value={profile.mentorship_intro} onChange={(event) => set({ mentorship_intro: event.target.value })} />
        </Field>
        <Field label="Courses intro">
          <input value={profile.courses_intro} onChange={(event) => set({ courses_intro: event.target.value })} />
        </Field>
        <Field label="Hobbies intro" wide>
          <input value={profile.hobbies_intro} onChange={(event) => set({ hobbies_intro: event.target.value })} />
        </Field>
        <Field label="Footer" wide>
          <input value={profile.footer} onChange={(event) => set({ footer: event.target.value })} />
        </Field>
      </div>
      <div className="grid-2">
        <ImageField label="Site mark" value={profile.site_mark_path} onChange={(site_mark_path) => set({ site_mark_path })} />
        <ImageField label="C.V. (PDF)" value={profile.cv_path} onChange={(cv_path) => set({ cv_path })} />
        <ImageField label="Lab logo" value={profile.lab_logo_path} onChange={(lab_logo_path) => set({ lab_logo_path })} />
        <ImageField label="University logo" value={profile.university_logo_path} onChange={(university_logo_path) => set({ university_logo_path })} />
        <ImageField label="Hobby map" value={profile.map_image_path} onChange={(map_image_path) => set({ map_image_path })} />
      </div>
      <div className="stack">
        <span className="hint">Portrait photos. The first photo is shown first in the carousel.</span>
        <div className="photo-row">
          {profile.photos.map((photo, index) => (
            <figure key={`${photo}-${index}`}>
              <img className="preview" src={photo} alt="" />
              <span className="actions">
                <button type="button" className="ghost" disabled={index === 0} onClick={() => set({ photos: move(profile.photos, index, -1) })}>
                  Up
                </button>
                <button type="button" className="danger" onClick={() => set({ photos: profile.photos.filter((_, itemIndex) => itemIndex !== index) })}>
                  Remove
                </button>
              </span>
            </figure>
          ))}
        </div>
        <input
          type="file"
          accept="image/*,.svg,.gif"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const url = await uploadFile(file);
            set({ photos: [...profile.photos, url] });
          }}
        />
      </div>
      <div className="stack">
        <span className="hint">Social links</span>
        {links.map((link, index) => (
          <div key={link.id || index} className="grid-2">
            <Field label="Label">
              <input value={link.label} onChange={(event) => setLinks(links.map((item, itemIndex) => (itemIndex === index ? { ...item, label: event.target.value } : item)))} />
            </Field>
            <Field label="URL">
              <input value={link.url} onChange={(event) => setLinks(links.map((item, itemIndex) => (itemIndex === index ? { ...item, url: event.target.value } : item)))} />
            </Field>
            <ImageField label="Icon" value={link.icon_path} onChange={(icon_path) => setLinks(links.map((item, itemIndex) => (itemIndex === index ? { ...item, icon_path } : item)))} />
            <button type="button" className="danger" onClick={() => setLinks(links.filter((_, itemIndex) => itemIndex !== index))}>
              Remove link
            </button>
          </div>
        ))}
        <button type="button" className="ghost" onClick={() => setLinks([...links, { id: 0, label: "", url: "", icon_path: "", sort_order: links.length }])}>
          Add link
        </button>
      </div>
      <Status error={error} pending={pending} />
      <button className="primary" type="submit">
        Save profile
      </button>
    </form>
  );
}

function move<T>(items: T[], index: number, direction: number) {
  const next = items.slice();
  const target = index + direction;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function Collection<T extends { id: number }>({
  path,
  items,
  heading,
  blank,
  title,
  reload,
  children,
}: {
  path: string;
  items: T[];
  heading: string;
  blank: T;
  title: (item: T) => string;
  reload: Reload;
  children: (draft: T, setDraft: (next: T) => void) => ReactNode;
}) {
  const [draft, setDraft] = useState(blank);
  const [editing, setEditing] = useState<number | null>(null);
  const { error, pending, run } = useForm(reload);

  async function save(event: FormEvent) {
    event.preventDefault();
    const { id: _id, sort_order: _order, ...body } = draft as T & { sort_order?: number };
    await run(async () => {
      if (editing) await api(`${path}/${editing}`, { method: "PUT", body: JSON.stringify(body) });
      else await api(path, { method: "POST", body: JSON.stringify(body) });
      setDraft(blank);
      setEditing(null);
    });
  }

  return (
    <div className="stack">
      <form className="panel" onSubmit={save}>
        <h2>{editing ? `Edit ${heading}` : `Add ${heading}`}</h2>
        {children(draft, setDraft)}
        <Status error={error} pending={pending} />
        <div className="actions">
          <button className="primary" type="submit">
            {editing ? "Update" : "Add"}
          </button>
          {editing && (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setEditing(null);
                setDraft(blank);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
      <ul className="editor-list">
        {items.map((item, index) => (
          <li key={item.id}>
            <p>{title(item)}</p>
            <span className="actions">
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setEditing(item.id);
                  setDraft(item);
                }}
              >
                Edit
              </button>
              <button type="button" className="ghost" disabled={index === 0} onClick={() => run(() => api(`${path}/reorder`, { method: "POST", body: JSON.stringify({ ids: move(items, index, -1).map((row) => row.id) }) }))}>
                Up
              </button>
              <button type="button" className="ghost" disabled={index === items.length - 1} onClick={() => run(() => api(`${path}/reorder`, { method: "POST", body: JSON.stringify({ ids: move(items, index, 1).map((row) => row.id) }) }))}>
                Down
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (window.confirm("Delete this item?")) run(() => api(`${path}/${item.id}`, { method: "DELETE" }));
                }}
              >
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const blankNews = { id: 0, when_label: "", text: "", kind: "paper", sort_order: 0 };
const blankTopic = { id: 0, slug: "", label: "", sort_order: 0 };
const blankPub: Publication = {
  id: 0, title: "", tile_title: "", summary: "", year: new Date().getFullYear(), venue: "", abstract: "", color: "#A8326B", cover_path: "", authors: [], topic_slugs: [], pdf_url: "", live_url: "", source_url: "", media: [], sort_order: 0,
};
const blankProject: Project = {
  id: 0, title: "", tile_title: "", summary: "", year_label: "", description: "", color: "#4F46E5", cover_path: "", authors: [], topic_slugs: [], pdf_url: "", live_url: "", source_url: "", media: [], sort_order: 0,
};
const blankRec: Recognition = { id: 0, image_path: "", alt: "", caption: "", search_text: "", sort_order: 0 };
const blankMentor: Mentorship = { id: 0, name: "", year: "", degree: "", school: "", photo_path: "", work: "", outcome: "", papers: [], sort_order: 0 };
const blankCourse: Course = { id: 0, code: "", code_label: "", color: "#2F6FED", name: "", role: "", term: "", student_count: "", description: "", topics: [], role_note: "", syllabus_url: "", materials_url: "", sort_order: 0 };
const blankHobby: Hobby = { id: 0, place_name: "", city_label: "", hobby: "", caption: "", color: "#818CF8", photo_path: "", x_percent: 50, y_percent: 50, latitude: null, longitude: null, sort_order: 0 };

export function NewsEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<NewsItem> path="/api/admin/news" items={site.news} heading="news" blank={blankNews} title={(item) => `${item.when_label} — ${item.text}`} reload={reload}>
      {(draft, setDraft) => (
        <div className="grid-2">
          <Field label="When">
            <input value={draft.when_label} onChange={(event) => setDraft({ ...draft, when_label: event.target.value })} />
          </Field>
          <Field label="Kind">
            <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value })}>
              <option value="paper">Paper</option>
              <option value="shield">Shield</option>
              <option value="talk">Talk</option>
            </select>
          </Field>
          <Field label="Text" wide>
            <textarea rows={3} value={draft.text} onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
          </Field>
        </div>
      )}
    </Collection>
  );
}

export function TopicEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<Topic> path="/api/admin/topics" items={site.topics} heading="topic" blank={blankTopic} title={(item) => item.label} reload={reload}>
      {(draft, setDraft) => (
        <div className="grid-2">
          <Field label="Label">
            <input value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
          </Field>
          <Field label="Slug">
            <input value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value.trim().toLowerCase().replace(/\s+/g, "-") })} />
          </Field>
        </div>
      )}
    </Collection>
  );
}

function WorkFields({
  draft,
  setDraft,
  topics,
  aboutLabel,
}: {
  draft: Publication | Project;
  setDraft: (next: Publication | Project) => void;
  topics: Topic[];
  aboutLabel: string;
}) {
  const project = "description" in draft;
  return (
    <div className="stack">
      <div className="grid-2">
        <Field label="Title">
          <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        </Field>
        <Field label="Tile title">
          <input value={draft.tile_title} onChange={(event) => setDraft({ ...draft, tile_title: event.target.value })} />
        </Field>
        <Field label="One-line summary" wide>
          <textarea rows={2} value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} />
        </Field>
        {project ? (
          <Field label="Year or status">
            <input value={(draft as Project).year_label} onChange={(event) => setDraft({ ...(draft as Project), year_label: event.target.value })} />
          </Field>
        ) : (
          <Field label="Year">
            <input type="number" value={(draft as Publication).year} onChange={(event) => setDraft({ ...(draft as Publication), year: Number(event.target.value) })} />
          </Field>
        )}
        {!project && (
          <Field label="Venue">
            <input value={(draft as Publication).venue} onChange={(event) => setDraft({ ...(draft as Publication), venue: event.target.value })} />
          </Field>
        )}
        <Field label="Color">
          <input type="color" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} />
        </Field>
        <ImageField label="Cover" value={draft.cover_path} onChange={(cover_path) => setDraft({ ...draft, cover_path })} />
        <Field label="PDF link or upload path">
          <input value={draft.pdf_url} onChange={(event) => setDraft({ ...draft, pdf_url: event.target.value })} />
        </Field>
        <ImageField label="Upload PDF" value="" onChange={(pdf_url) => setDraft({ ...draft, pdf_url })} />
        <Field label="Try Live URL">
          <input value={draft.live_url} onChange={(event) => setDraft({ ...draft, live_url: event.target.value })} />
        </Field>
        <Field label="Source code URL">
          <input value={draft.source_url} onChange={(event) => setDraft({ ...draft, source_url: event.target.value })} />
        </Field>
      </div>
      <Field label={aboutLabel} wide>
        <textarea
          rows={5}
          value={project ? (draft as Project).description : (draft as Publication).abstract}
          onChange={(event) =>
            project
              ? setDraft({ ...(draft as Project), description: event.target.value })
              : setDraft({ ...(draft as Publication), abstract: event.target.value })
          }
        />
      </Field>
      <MediaFields media={draft.media} onChange={(media) => setDraft({ ...draft, media })} />
      <TopicChecks topics={topics} selected={draft.topic_slugs} onChange={(topic_slugs) => setDraft({ ...draft, topic_slugs })} />
      <AuthorsFields authors={draft.authors} onChange={(authors) => setDraft({ ...draft, authors })} />
    </div>
  );
}

export function PublicationEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<Publication> path="/api/admin/publications" items={site.publications} heading="publication" blank={blankPub} title={(item) => item.title} reload={reload}>
      {(draft, setDraft) => <WorkFields draft={draft} setDraft={(next) => setDraft(next as Publication)} topics={site.topics} aboutLabel="Abstract" />}
    </Collection>
  );
}

export function ProjectEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<Project> path="/api/admin/projects" items={site.projects} heading="project" blank={blankProject} title={(item) => item.title} reload={reload}>
      {(draft, setDraft) => <WorkFields draft={draft} setDraft={(next) => setDraft(next as Project)} topics={site.topics} aboutLabel="About this project" />}
    </Collection>
  );
}

const blankGroupPhoto: GroupPhoto = { id: 0, image_path: "", title: "", description: "", alt: "", focus_y: 50, sort_order: 0 };

export function GroupPhotoEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<GroupPhoto> path="/api/admin/group_photos" items={site.group_photos || []} heading="group photo" blank={blankGroupPhoto} title={(item) => item.title || "Group photo"} reload={reload}>
      {(draft, setDraft) => (
        <div className="grid-2">
          <ImageField label="Photo" value={draft.image_path} onChange={(image_path) => setDraft({ ...draft, image_path })} />
          <Field label="Title">
            <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          </Field>
          <Field label="Description" wide>
            <textarea rows={3} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
          </Field>
          <Field label="Alt text">
            <input value={draft.alt} onChange={(event) => setDraft({ ...draft, alt: event.target.value })} />
          </Field>
          <Field label="Part of a tall photo to keep (0 = top, 100 = bottom)">
            <input type="number" min={0} max={100} value={draft.focus_y} onChange={(event) => setDraft({ ...draft, focus_y: Math.min(100, Math.max(0, Number(event.target.value) || 0)) })} />
          </Field>
        </div>
      )}
    </Collection>
  );
}

export function RecognitionEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<Recognition> path="/api/admin/recognitions" items={site.recognitions} heading="recognition" blank={blankRec} title={(item) => item.caption} reload={reload}>
      {(draft, setDraft) => (
        <div className="grid-2">
          <ImageField label="Photo" value={draft.image_path} onChange={(image_path) => setDraft({ ...draft, image_path })} />
          <Field label="Alt text">
            <input value={draft.alt} onChange={(event) => setDraft({ ...draft, alt: event.target.value })} />
          </Field>
          <Field label="Caption (a YouTube or Vimeo link here shows the video instead of the photo)" wide>
            <textarea rows={3} value={draft.caption} onChange={(event) => setDraft({ ...draft, caption: event.target.value })} />
          </Field>
          <Field label="Extra search words" wide>
            <input value={draft.search_text} onChange={(event) => setDraft({ ...draft, search_text: event.target.value })} />
          </Field>
        </div>
      )}
    </Collection>
  );
}

const blankBlock: Block = { id: 0, title: "", body: "", image_path: "", image_position: "left", video_url: "", link_url: "", link_label: "", placement: "after_about", position: "bottom", hidden: false, sort_order: 0 };

const PLACEMENTS: [Block["placement"], string][] = [
  ["after_about", "Below the About section"],
  ["pubs", "Publications tab"],
  ["recog", "Recognitions tab"],
  ["proj", "Projects tab"],
  ["team", "Team tab"],
  ["course", "Courses tab"],
  ["hobby", "Hobbies tab"],
];

export function BlockEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <div className="stack">
      <p className="hint">Free-form sections: a title, text, a picture and a link, below About or at the top or bottom of any tab. Blank lines start new paragraphs; **bold** works.</p>
      <Collection<Block> path="/api/admin/blocks" items={site.blocks} heading="block" blank={blankBlock} title={(item) => item.title || "(untitled block)"} reload={reload}>
        {(draft, setDraft) => (
          <div className="grid-2">
            <Field label="Title">
              <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </Field>
            <Field label="Where">
              <select value={draft.placement} onChange={(event) => setDraft({ ...draft, placement: event.target.value as Block["placement"] })}>
                {PLACEMENTS.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </Field>
            <Field label="Text" wide>
              <textarea rows={6} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
            </Field>
            <ImageField label="Picture" value={draft.image_path} onChange={(image_path) => setDraft({ ...draft, image_path })} />
            <Field label="Picture position">
              <select value={draft.image_position} onChange={(event) => setDraft({ ...draft, image_position: event.target.value as Block["image_position"] })}>
                <option value="left">Left</option>
                <option value="right">Right</option>
                <option value="top">Top</option>
              </select>
            </Field>
            <Field label="YouTube, Vimeo or Google Drive video link">
              <input value={draft.video_url} placeholder="https://www.youtube.com/watch?v=…" onChange={(event) => setDraft({ ...draft, video_url: event.target.value })} />
            </Field>
            <Field label="Link">
              <input value={draft.link_url} onChange={(event) => setDraft({ ...draft, link_url: event.target.value })} />
            </Field>
            <Field label="Link text">
              <input value={draft.link_label} placeholder="Learn more" onChange={(event) => setDraft({ ...draft, link_label: event.target.value })} />
            </Field>
            {draft.placement !== "after_about" && (
              <Field label="In the tab">
                <select value={draft.position} onChange={(event) => setDraft({ ...draft, position: event.target.value as Block["position"] })}>
                  <option value="top">Above the tab's content</option>
                  <option value="bottom">Below the tab's content</option>
                </select>
              </Field>
            )}
            <Field label="Show the travel map above the text">
              <input type="checkbox" checked={!!draft.show_map} onChange={(event) => setDraft({ ...draft, show_map: event.target.checked })} />
            </Field>
            <Field label="Hidden">
              <input type="checkbox" checked={draft.hidden} onChange={(event) => setDraft({ ...draft, hidden: event.target.checked })} />
            </Field>
          </div>
        )}
      </Collection>
    </div>
  );
}

const blankPerson: Person = { id: 0, name: "", aliases: [], photo_path: "", affiliation: "", role: "", email: "", url: "", hidden: false, sort_order: 0 };

export function PeopleEditor({ site, reload }: { site: Site; reload: Reload }) {
  const listed = new Set(site.people.map((person) => person.name.toLowerCase()));
  const coauthors = site.team.filter((member) => member.person_id === null && !listed.has(member.name.toLowerCase())).map((member) => member.name);
  return (
    <div className="stack">
      <p className="hint">
        Co-authors appear on the Team tab automatically. Add someone here only to give them a photo, affiliation, connection, email or link, to merge spellings of
        their name, to hide them, or to add a lab member without a paper yet. Use exactly the name from the author list.
        {coauthors.length > 0 && ` Co-authors without details: ${coauthors.join(", ")}.`}
      </p>
      <Collection<Person> path="/api/admin/people" items={site.people} heading="person" blank={blankPerson} title={(item) => item.name + (item.hidden ? " (hidden)" : "")} reload={reload}>
        {(draft, setDraft) => (
          <div className="grid-2">
            <Field label="Name (as in the author list)">
              <input value={draft.name} list="coauthor-names" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              <datalist id="coauthor-names">
                {coauthors.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </Field>
            <Field label="Other spellings (comma separated)">
              <input
                value={draft.aliases.join(", ")}
                onChange={(event) => setDraft({ ...draft, aliases: event.target.value.split(",").map((part) => part.trim()).filter(Boolean) })}
              />
            </Field>
            <Field label="Affiliation">
              <input value={draft.affiliation} placeholder="Temple University" onChange={(event) => setDraft({ ...draft, affiliation: event.target.value })} />
            </Field>
            <Field label="How you are connected">
              <input value={draft.role} placeholder="PhD supervisor" onChange={(event) => setDraft({ ...draft, role: event.target.value })} />
            </Field>
            <Field label="Email (visitors can see it)">
              <input type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
            </Field>
            <Field label="Link (homepage, Scholar…)">
              <input value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} />
            </Field>
            <ImageField label="Photo" value={draft.photo_path} onChange={(photo_path) => setDraft({ ...draft, photo_path })} />
            <Field label="Hide from the Team tab">
              <input type="checkbox" checked={draft.hidden} onChange={(event) => setDraft({ ...draft, hidden: event.target.checked })} />
            </Field>
          </div>
        )}
      </Collection>
    </div>
  );
}

export function MentorshipEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<Mentorship> path="/api/admin/mentorships" items={site.mentorships} heading="mentorship" blank={blankMentor} title={(item) => item.name} reload={reload}>
      {(draft, setDraft) => (
        <div className="stack">
          <div className="grid-2">
            <Field label="Name">
              <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </Field>
            <Field label="Year">
              <input value={draft.year} onChange={(event) => setDraft({ ...draft, year: event.target.value })} />
            </Field>
            <Field label="Degree or role">
              <input value={draft.degree} onChange={(event) => setDraft({ ...draft, degree: event.target.value })} />
            </Field>
            <Field label="School">
              <input value={draft.school} onChange={(event) => setDraft({ ...draft, school: event.target.value })} />
            </Field>
            <ImageField label="Photo" value={draft.photo_path} onChange={(photo_path) => setDraft({ ...draft, photo_path })} />
            <Field label="What they worked on" wide>
              <textarea rows={3} value={draft.work} onChange={(event) => setDraft({ ...draft, work: event.target.value })} />
            </Field>
            <Field label="Outcome, if there is no paper" wide>
              <input value={draft.outcome} onChange={(event) => setDraft({ ...draft, outcome: event.target.value })} />
            </Field>
          </div>
          {draft.papers.map((paper, index) => (
            <div key={index} className="grid-2">
              <Field label="Paper">
                <select
                  value={paper.publication_id}
                  onChange={(event) => {
                    const papers = draft.papers.map((item, itemIndex) => (itemIndex === index ? { ...item, publication_id: Number(event.target.value) } : item));
                    setDraft({ ...draft, papers });
                  }}
                >
                  <option value={0}>Choose a publication</option>
                  {site.publications.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Button label">
                <input
                  value={paper.label}
                  onChange={(event) => {
                    const papers: PaperLink[] = draft.papers.map((item, itemIndex) => (itemIndex === index ? { ...item, label: event.target.value } : item));
                    setDraft({ ...draft, papers });
                  }}
                />
              </Field>
              <button type="button" className="danger" onClick={() => setDraft({ ...draft, papers: draft.papers.filter((_, itemIndex) => itemIndex !== index) })}>
                Remove paper
              </button>
            </div>
          ))}
          <button type="button" className="ghost" onClick={() => setDraft({ ...draft, papers: [...draft.papers, { publication_id: site.publications[0]?.id || 0, label: "" }] })}>
            Link a paper
          </button>
        </div>
      )}
    </Collection>
  );
}

export function CourseEditor({ site, reload }: { site: Site; reload: Reload }) {
  const [topicText, setTopicText] = useState("");
  return (
    <Collection<Course> path="/api/admin/courses" items={site.courses} heading="course" blank={blankCourse} title={(item) => item.name} reload={reload}>
      {(draft, setDraft) => (
        <div className="stack">
          <div className="grid-2">
            <Field label="Short code">
              <input value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} />
            </Field>
            <Field label="Course code">
              <input value={draft.code_label} onChange={(event) => setDraft({ ...draft, code_label: event.target.value })} />
            </Field>
            <Field label="Name" wide>
              <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </Field>
            <Field label="Role">
              <input value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value })} />
            </Field>
            <Field label="Term">
              <input value={draft.term} onChange={(event) => setDraft({ ...draft, term: event.target.value })} />
            </Field>
            <Field label="Students">
              <input value={draft.student_count} onChange={(event) => setDraft({ ...draft, student_count: event.target.value })} />
            </Field>
            <Field label="Color">
              <input type="color" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} />
            </Field>
            <Field label="Description" wide>
              <textarea rows={3} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </Field>
            <Field label="My role" wide>
              <textarea rows={2} value={draft.role_note} onChange={(event) => setDraft({ ...draft, role_note: event.target.value })} />
            </Field>
            <Field label="Syllabus URL">
              <input value={draft.syllabus_url} onChange={(event) => setDraft({ ...draft, syllabus_url: event.target.value })} />
            </Field>
            <ImageField label="Upload syllabus" value="" onChange={(syllabus_url) => setDraft({ ...draft, syllabus_url })} />
            <Field label="Materials URL">
              <input value={draft.materials_url} onChange={(event) => setDraft({ ...draft, materials_url: event.target.value })} />
            </Field>
            <ImageField label="Upload materials" value="" onChange={(materials_url) => setDraft({ ...draft, materials_url })} />
          </div>
          <div className="checks">
            {draft.topics.map((topic) => (
              <button key={topic} type="button" className="ghost" onClick={() => setDraft({ ...draft, topics: draft.topics.filter((item) => item !== topic) })}>
                {topic} ×
              </button>
            ))}
          </div>
          <div className="inline">
            <input value={topicText} placeholder="Add a topic" onChange={(event) => setTopicText(event.target.value)} />
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const next = topicText.trim();
                if (!next) return;
                setDraft({ ...draft, topics: [...draft.topics, next] });
                setTopicText("");
              }}
            >
              Add topic
            </button>
          </div>
        </div>
      )}
    </Collection>
  );
}

export function HobbyEditor({ site, reload }: { site: Site; reload: Reload }) {
  return (
    <Collection<Hobby> path="/api/admin/hobbies" items={site.hobbies} heading="place" blank={blankHobby} title={(item) => `${item.city_label} — ${item.hobby}`} reload={reload}>
      {(draft, setDraft) => (
        <div className="grid-2">
          <Field label="Place">
            <input value={draft.place_name} onChange={(event) => setDraft({ ...draft, place_name: event.target.value })} />
          </Field>
          <Field label="Map label">
            <input value={draft.city_label} onChange={(event) => setDraft({ ...draft, city_label: event.target.value })} />
          </Field>
          <Field label="Hobby">
            <input value={draft.hobby} onChange={(event) => setDraft({ ...draft, hobby: event.target.value })} />
          </Field>
          <Field label="Pin color">
            <input type="color" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} />
          </Field>
          <Field label="Latitude (e.g. 23.81)">
            <input type="number" step="0.0001" value={draft.latitude ?? ""} onChange={(event) => setDraft({ ...draft, latitude: event.target.value === "" ? null : Number(event.target.value) })} />
          </Field>
          <Field label="Longitude (e.g. 90.41)">
            <input type="number" step="0.0001" value={draft.longitude ?? ""} onChange={(event) => setDraft({ ...draft, longitude: event.target.value === "" ? null : Number(event.target.value) })} />
          </Field>
          <ImageField label="Photo" value={draft.photo_path} onChange={(photo_path) => setDraft({ ...draft, photo_path })} />
          <Field label="Story" wide>
            <textarea rows={3} value={draft.caption} onChange={(event) => setDraft({ ...draft, caption: event.target.value })} />
          </Field>
        </div>
      )}
    </Collection>
  );
}
