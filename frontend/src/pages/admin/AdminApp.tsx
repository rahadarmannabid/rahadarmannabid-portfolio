import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import type { Message, Site, VisitorQuestion } from "../../types";
import { CourseEditor, GroupPhotoEditor, HobbyEditor, MentorshipEditor, PeopleEditor, BlockEditor, NewsEditor, ProfileEditor, ProjectEditor, PublicationEditor, RecognitionEditor, TopicEditor } from "./editors";

const SECTIONS = [
  ["profile", "Profile"],
  ["news", "News"],
  ["topics", "Topics"],
  ["publications", "Publications"],
  ["projects", "Projects"],
  ["recognitions", "Recognitions"],
  ["people", "Team"],
  ["group_photos", "Group photos"],
  ["blocks", "Blocks"],
  ["mentorships", "Mentorship"],
  ["courses", "Courses"],
  ["hobbies", "Hobbies"],
  ["messages", "Messages"],
  ["questions", "Questions"],
] as const;

type Section = (typeof SECTIONS)[number][0];

export function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [site, setSite] = useState<Site | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [questions, setQuestions] = useState<VisitorQuestion[]>([]);
  const [section, setSection] = useState<Section>("profile");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const [nextSite, nextMessages, nextQuestions] = await Promise.all([
      api<Site>("/api/site"),
      api<Message[]>("/api/admin/messages"),
      api<VisitorQuestion[]>("/api/admin/questions"),
    ]);
    setSite(nextSite);
    setMessages(nextMessages);
    setQuestions(nextQuestions);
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
  const unread: Partial<Record<Section, number>> = {
    messages: messages.filter((item) => !item.is_read).length,
    questions: questions.filter((item) => !item.is_read).length,
  };

  return (
    <div className="admin-body">
      <div className="admin-shell">
        <nav className="admin-nav">
          <strong>Site editor</strong>
          {SECTIONS.map(([id, label]) => (
            <button key={id} type="button" className={section === id ? "on" : ""} onClick={() => setSection(id)}>
              {label}
              {unread[id] ? ` (${unread[id]})` : ""}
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
          {section === "group_photos" && <GroupPhotoEditor site={site} reload={load} />}
          {section === "blocks" && <BlockEditor site={site} reload={load} />}
          {section === "mentorships" && <MentorshipEditor site={site} reload={load} />}
          {section === "courses" && <CourseEditor site={site} reload={load} />}
          {section === "hobbies" && <HobbyEditor site={site} reload={load} />}
          {section === "messages" && <Messages items={messages} reload={load} />}
          {section === "questions" && <Questions items={questions} reload={load} />}
        </main>
      </div>
    </div>
  );
}

/** The server stores times in UTC, without saying so. */
function when(value: string) {
  return new Date(`${value}Z`).toLocaleString();
}

function Questions({ items, reload }: { items: VisitorQuestion[]; reload: () => Promise<void> }) {
  if (!items.length) return <p className="hint">No questions yet. Whatever visitors ask the chat on your site is saved here.</p>;
  const unread = items.filter((item) => !item.is_read).map((item) => item.id);
  const markRead = (ids: number[]) => api("/api/admin/questions/read", { method: "POST", body: JSON.stringify({ ids }) }).then(reload);
  return (
    <>
      <div className="inline">
        <p className="hint">What visitors asked the chat, newest first. Questions with the same chat code came from one conversation.</p>
        {unread.length > 0 && (
          <button type="button" className="ghost" onClick={() => markRead(unread)}>
            Mark all read
          </button>
        )}
      </div>
      <ul className="editor-list">
        {items.map((item) => (
          <li key={item.id} className={item.is_read ? "message" : "message unread"}>
            <div className="question">
              <p>
                <strong>{item.question}</strong>
              </p>
              <p className="hint">
                {when(item.created_at)}
                {item.chat_id && ` · chat ${item.chat_id.slice(0, 5)}`}
              </p>
              {item.answer ? (
                <details>
                  <summary>Answer</summary>
                  <p>{item.answer}</p>
                </details>
              ) : (
                <p className="error">Not answered</p>
              )}
            </div>
            <span className="actions">
              {!item.is_read && (
                <button type="button" className="ghost" onClick={() => markRead([item.id])}>
                  Mark read
                </button>
              )}
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (window.confirm("Delete this question?")) api(`/api/admin/questions/${item.id}`, { method: "DELETE" }).then(reload);
                }}
              >
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
    </>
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
              {item.reason} · {when(item.created_at)}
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
