import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import type { Message, Site } from "../../types";
import { CourseEditor, HobbyEditor, MentorshipEditor, PeopleEditor, BlockEditor, NewsEditor, ProfileEditor, ProjectEditor, PublicationEditor, RecognitionEditor, TopicEditor } from "./editors";

const SECTIONS = [
  ["profile", "Profile"],
  ["news", "News"],
  ["topics", "Topics"],
  ["publications", "Publications"],
  ["projects", "Projects"],
  ["recognitions", "Recognitions"],
  ["people", "Team"],
  ["blocks", "Blocks"],
  ["mentorships", "Mentorship"],
  ["courses", "Courses"],
  ["hobbies", "Hobbies"],
  ["messages", "Messages"],
] as const;

type Section = (typeof SECTIONS)[number][0];

export function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [site, setSite] = useState<Site | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [section, setSection] = useState<Section>("profile");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const [nextSite, nextMessages] = await Promise.all([api<Site>("/api/site"), api<Message[]>("/api/admin/messages")]);
    setSite(nextSite);
    setMessages(nextMessages);
  }

  useEffect(() => {
    api("/api/admin/me")
      .then(() => load())
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false));
  }, []);

  async function login(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/admin/login", { method: "POST", body: JSON.stringify({ password }) });
      await load();
      setAuthed(true);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    }
  }

  async function logout() {
    await api("/api/admin/logout", { method: "POST" });
    setAuthed(false);
    setSite(null);
  }

  if (authed === null) return <p className="status">Loading…</p>;

  if (!authed) {
    return (
      <form className="login" onSubmit={login}>
        <h1>Edit your site</h1>
        <p>Sign in with the admin password from the server environment.</p>
        <label className="field">
          Password
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit">Sign in</button>
      </form>
    );
  }

  if (!site) return <p className="status">Loading…</p>;
  const unread = messages.filter((message) => !message.is_read).length;

  return (
    <div className="admin-body">
      <div className="admin-shell">
        <nav className="admin-nav">
          <strong>Site editor</strong>
          {SECTIONS.map(([id, label]) => (
            <button key={id} type="button" className={section === id ? "on" : ""} onClick={() => setSection(id)}>
              {label}
              {id === "messages" && unread ? ` (${unread})` : ""}
            </button>
          ))}
          <Link to="/">View site</Link>
          <button type="button" onClick={logout}>
            Sign out
          </button>
        </nav>
        <main className="admin-main">
          <h1>{SECTIONS.find(([id]) => id === section)?.[1]}</h1>
          {section === "profile" && <ProfileEditor key={site.profile.id} site={site} reload={load} />}
          {section === "news" && <NewsEditor site={site} reload={load} />}
          {section === "topics" && <TopicEditor site={site} reload={load} />}
          {section === "publications" && <PublicationEditor site={site} reload={load} />}
          {section === "projects" && <ProjectEditor site={site} reload={load} />}
          {section === "recognitions" && <RecognitionEditor site={site} reload={load} />}
          {section === "people" && <PeopleEditor site={site} reload={load} />}
          {section === "blocks" && <BlockEditor site={site} reload={load} />}
          {section === "mentorships" && <MentorshipEditor site={site} reload={load} />}
          {section === "courses" && <CourseEditor site={site} reload={load} />}
          {section === "hobbies" && <HobbyEditor site={site} reload={load} />}
          {section === "messages" && <Messages items={messages} reload={load} />}
        </main>
      </div>
    </div>
  );
}

function Messages({ items, reload }: { items: Message[]; reload: () => Promise<void> }) {
  if (!items.length) return <p className="hint">No messages yet.</p>;
  return (
    <ul className="editor-list">
      {items.map((item) => (
        <li key={item.id} className={item.is_read ? "message" : "message unread"}>
          <div>
            <p>
              <strong>{item.name}</strong> · {item.email}
            </p>
            <p>
              {item.reason} · {new Date(item.created_at).toLocaleString()}
            </p>
            <p>{item.message}</p>
          </div>
          <span className="actions">
            {!item.is_read && (
              <button type="button" className="ghost" onClick={() => api(`/api/admin/messages/${item.id}/read`, { method: "POST" }).then(reload)}>
                Mark read
              </button>
            )}
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (window.confirm("Delete this message?")) api(`/api/admin/messages/${item.id}`, { method: "DELETE" }).then(reload);
              }}
            >
              Delete
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}
