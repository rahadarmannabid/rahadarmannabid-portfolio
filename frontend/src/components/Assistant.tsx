import {
  ClipboardEvent,
  DragEvent,
  FormEvent,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, ApiError } from "../api";

type Status = { unlocked: boolean; configured: boolean; model: string; password_every_change: boolean; web_search: string; visitor_chat?: boolean };
type Change = { field: string; before: unknown; after: unknown };
type PreviewItem = { action: string; section?: string; id?: number; title?: string; changes: Change[] };
type Proposal = { id: number; status: string; preview: PreviewItem[]; error: string; revision_id: number | null };
type StoredFile = { id: number; name: string; kind: string; size_kb: number; note: string; uploaded: string; source?: string };
type Item =
  | { kind: "user"; text: string; files: StoredFile[] }
  | { kind: "file"; file: StoredFile }
  | { kind: "assistant"; text: string }
  | { kind: "tool"; name?: string; text: string }
  | { kind: "error"; text: string }
  | { kind: "proposal"; proposal: Proposal };
type Conversation = { id: number; title: string; updated_at: string };
type Memory = { id: number; text: string };
type Attachment = { key: string; name: string; file?: StoredFile; error?: string };
type View = "ask" | "chat" | "history" | "memory";

// On your own computer the editing side is always there. On a public address visitors get only the questions side:
// the owner opens editing with the lock button in the header (or ?edit in the URL) and the password, and from
// then on this browser shows the Edit tab.
const IS_LOCAL = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(window.location.hostname);
// The assistant's own screenshots load the page with ?capture=1: leave the sidebar out of them.
const IS_CAPTURE = new URLSearchParams(window.location.search).has("capture");
const SHOWN_KEY = "assistant-shown"; // the editing side was opened in this tab, or (in localStorage) unlocked in this browser
const VIEW_KEY = "shongshkar-view";
const IS_EDIT_LINK = new URLSearchParams(window.location.search).has("edit");
const COLLAPSED_KEY = "assistant-collapsed";
const WIDTH_KEY = "assistant-width";
const MIN_WIDTH = 340;
const MAX_WIDTH = 720;
const RAIL_WIDTH = 52;

const SUGGESTIONS = [
  "Add a news item: our paper was accepted at CHI 2027.",
  "Make the background off-white and hide the Hobbies tab.",
  "Find my latest paper online, download the PDF and add it.",
  "Shorten every publication summary to one sentence.",
];

const ACTION_LABEL: Record<string, string> = { create: "Add", update: "Edit", delete: "Remove", reorder: "Reorder", restore: "Restore" };
const STATUS_LABEL: Record<string, string> = { pending: "Awaiting approval", applied: "Applied", discarded: "Discarded", undone: "Undone", failed: "Failed", draft: "Draft" };

// ---------- icons ----------

function Svg({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}
const Icon = {
  spark: (s?: number) => <Svg size={s}><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></Svg>,
  plus: () => <Svg><path d="M12 5v14M5 12h14" /></Svg>,
  lock: () => <Svg><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Svg>,
  collapse: () => <Svg><path d="M13 6l6 6-6 6M5 6l6 6-6 6" /></Svg>,
  expand: () => <Svg><path d="M11 6l-6 6 6 6M19 6l-6 6 6 6" /></Svg>,
  history: () => <Svg><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Svg>,
  memory: () => <Svg><path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16l-8-4-8 4z" /></Svg>,
  chat: () => <Svg><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></Svg>,
  clip: () => <Svg><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" /></Svg>,
  send: () => <Svg><path d="M12 19V5M5 12l7-7 7 7" /></Svg>,
  close: () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>,
  trash: () => <Svg><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>,
  file: () => <Svg><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /></Svg>,
  globe: () => <Svg><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Svg>,
  search: () => <Svg><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Svg>,
  download: () => <Svg><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></Svg>,
  edit: () => <Svg><path d="M4 20h4L19 9l-4-4L4 16z" /></Svg>,
  eye: () => <Svg><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Svg>,
  alert: () => <Svg><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></Svg>,
  check: () => <Svg><path d="M5 12l5 5L20 7" /></Svg>,
};

function toolIcon(name?: string) {
  if (name === "web_search") return Icon.search();
  if (name === "fetch_url") return Icon.globe();
  if (name === "download_file") return Icon.download();
  if (name === "propose_change") return Icon.edit();
  if (name === "remember" || name === "forget") return Icon.memory();
  if (name && /file/.test(name)) return Icon.file();
  return Icon.eye();
}

// ---------- light markdown for replies (bold, italics, code, links, lists, headings) ----------

function inline(text: string, keyBase: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?)\]]|\*[^*\s][^*]*\*)/g;
  return text.split(pattern).map((part, index) => {
    const key = `${keyBase}-${index}`;
    if (index % 2 === 0) return part;
    if (part.startsWith("**")) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) return <code key={key}>{part.slice(1, -1)}</code>;
    if (part.startsWith("[")) {
      const match = part.match(/^\[([^\]]+)\]\((.+)\)$/);
      return match ? <a key={key} href={match[2]} target="_blank" rel="noopener noreferrer">{match[1]}</a> : part;
    }
    if (part.startsWith("http")) return <a key={key} href={part} target="_blank" rel="noopener noreferrer">{part}</a>;
    return <em key={key}>{part.slice(1, -1)}</em>;
  });
}

const RETRY_TEXT = "Try again: continue my last request from where you stopped.";

// ---------- the visitors' chat: no password, answers only from the site ----------

type AskTurn = { role: "user" | "assistant" | "tool" | "error"; text: string };
const ASK_KEY = "shongshkar-ask";
const ASK_ID_KEY = "shongshkar-ask-id";

/** A random label for this chat, so the question log can keep follow-up questions together. */
function askChatId(): string {
  let id = sessionStorage.getItem(ASK_ID_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 12);
    sessionStorage.setItem(ASK_ID_KEY, id);
  }
  return id;
}

function loadAskTurns(): AskTurn[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ASK_KEY) || "[]");
    return Array.isArray(saved) ? saved.slice(-60) : [];
  } catch {
    return [];
  }
}

function VisitorChat({ ownerName }: { ownerName: string }) {
  const [turns, setTurns] = useState<AskTurn[]>(loadAskTurns);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const first = ownerName.split(" ")[0] || "the owner";
  const suggestions = [
    `What is ${first}'s research about?`,
    `Summarize ${first}'s most recent paper`,
    `What awards has ${first} received?`,
    `How can I get in touch with ${first}?`,
  ];

  useEffect(() => {
    sessionStorage.setItem(ASK_KEY, JSON.stringify(turns.slice(-60)));
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  async function ask(question: string, earlier: AskTurn[]) {
    if (!question.trim() || busy) return;
    // The server reads only the last few turns, and rejects longer histories.
    const history = earlier
      .filter((turn) => turn.role === "user" || turn.role === "assistant")
      .slice(-12)
      .map(({ role, text }) => ({ role, text: text.slice(0, 4000) }));
    setTurns([...earlier, { role: "user", text: question }]);
    setBusy(true);
    setProgress("Thinking…");
    try {
      const response = await fetch("/api/assistant/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: question.slice(0, 2000), history, chat_id: askChatId() }),
      });
      if (!response.ok || !response.body) {
        let detail = "The chat is not available right now.";
        try {
          detail = (await response.json()).detail || detail;
        } catch {
          /* no json body */
        }
        throw new Error(typeof detail === "string" ? detail : "Please ask a shorter question.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";
        for (const chunk of chunks) {
          const line = chunk.split("\n").find((part) => part.startsWith("data: "));
          if (!line) continue;
          const event = JSON.parse(line.slice(6)) as { type: string; text?: string };
          if (event.type === "status") setProgress(event.text || "");
          else if (event.type === "tool" || event.type === "text" || event.type === "error")
            setTurns((current) => [...current, { role: event.type === "text" ? "assistant" : (event.type as "tool" | "error"), text: event.text || "" }]);
        }
      }
    } catch (err) {
      setTurns((current) => [...current, { role: "error", text: err instanceof Error ? err.message : "Something went wrong." }]);
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    setText("");
    if (textRef.current) textRef.current.style.height = "auto";
    ask(question, turns);
  }

  function retry() {
    const lastUser = [...turns].reverse().findIndex((turn) => turn.role === "user");
    if (lastUser < 0) return;
    const index = turns.length - 1 - lastUser;
    ask(turns[index].text, turns.slice(0, index));
  }

  return (
    <>
      <div className="ai-scroll ai-thread" ref={listRef}>
        {turns.length === 0 ? (
          <div className="ai-welcome">
            <span className="ai-welcome-mark">{Icon.spark(22)}</span>
            <h2>Hi, I'm <span className="ai-brand-name">Shongshkar</span>. Ask me about {ownerName || "this site"}.</h2>
            <p>I answer from this site: research, papers, projects, and the CV. I can also explain and compare the papers.</p>
            <div className="ai-suggestions">
              {suggestions.map((suggestion) => (
                <button key={suggestion} type="button" onClick={() => ask(suggestion, turns)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn, index) =>
            turn.role === "user" ? (
              <div key={index} className="ai-turn ai-turn-user">
                <div className="ai-bubble">{turn.text}</div>
              </div>
            ) : turn.role === "assistant" ? (
              <div key={index} className="ai-turn ai-turn-assistant">
                <span className="ai-avatar">{Icon.spark(14)}</span>
                <Markdown text={turn.text} />
              </div>
            ) : turn.role === "tool" ? (
              <div key={index} className="ai-activity">
                <div className="ai-step">
                  <span className="ai-step-icon">{Icon.file()}</span>
                  <span>{turn.text}</span>
                </div>
              </div>
            ) : (
              <div key={index} className="ai-alert">
                {Icon.alert()}
                <span>{turn.text}</span>
                {index === turns.length - 1 && !busy && (
                  <button type="button" className="ai-retry" onClick={retry}>
                    Try again
                  </button>
                )}
              </div>
            ),
          )
        )}
        {busy && (
          <div className="ai-thinking">
            <span className="ai-typing"><i /><i /><i /></span>
            {progress || "Thinking…"}
          </div>
        )}
      </div>

      <form className="ai-composer" onSubmit={submit}>
        <div className="ai-input">
          <textarea
            ref={textRef}
            value={text}
            maxLength={2000}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={`Ask about ${first}'s work…`}
            rows={1}
            onInput={(event) => {
              const el = event.currentTarget;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
            }}
          />
          <div className="ai-input-bar">
            <span className="ai-hint ai-hint-wrap">Answers come from this site only, and can contain mistakes. Questions are saved.</span>
            <button type="submit" className="ai-send" disabled={!text.trim() || busy} title="Send">
              {Icon.send()}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}

function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[]; start: number } | null = null;
  const flush = () => {
    if (!list) return;
    const items = list.items.map((item, i) => <li key={i}>{inline(item, `li-${blocks.length}-${i}`)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length} start={list.start}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [], start: numbered ? Number(numbered[1]) : 1 };
      }
      list.items.push(bullet ? bullet[1] : numbered![2]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) blocks.push(<p key={blocks.length} className="ai-md-h">{inline(heading[1], `h-${blocks.length}`)}</p>);
    else blocks.push(<p key={blocks.length}>{inline(line, `p-${blocks.length}`)}</p>);
  }
  flush();
  return <div className="ai-md">{blocks}</div>;
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") return value.length > 240 ? `${value.slice(0, 240)}…` : value;
  const text = JSON.stringify(value);
  return text.length > 240 ? `${text.slice(0, 240)}…` : text;
}

const MEDIA_IMAGE = /^\/media\/[\w-]+\.(png|jpe?g|gif|webp|svg)$/i;
const MEDIA_PDF = /^\/media\/[\w-]+\.pdf$/i;

function fileUrl(file: StoredFile) {
  return `/api/assistant/files/${file.id}/content`;
}

function hostOf(url?: string) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

/** A file pulled from the internet (or attached), shown in the chat before anything goes on the site. */
function FilePreview({ file }: { file: StoredFile }) {
  const url = fileUrl(file);
  const host = hostOf(file.source);
  const isScreenshot = !file.source && /^(Screenshot|Preview)/.test(file.note || "");
  return (
    <figure className="ai-preview">
      {file.kind === "image" ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="ai-preview-media">
          <img src={url} alt={file.name} loading="lazy" />
        </a>
      ) : file.kind === "pdf" ? (
        <div className="ai-preview-media pdf">
          <iframe src={`${url}#toolbar=0&view=FitH`} title={file.name} loading="lazy" />
        </div>
      ) : null}
      <figcaption>
        <span className="ai-preview-icon">{file.kind === "image" ? Icon.eye() : Icon.file()}</span>
        <span className="ai-preview-text">
          <span className="ai-preview-name">{file.name}</span>
          <span className="ai-preview-sub">
            {file.source ? (
              <>
                Downloaded from{" "}
                <a href={file.source} target="_blank" rel="noopener noreferrer">
                  {host || "the web"}
                </a>
              </>
            ) : isScreenshot ? (
              file.note
            ) : (
              "Attached"
            )}{" "}
            {!isScreenshot && <>· {file.size_kb} KB</>}{file.kind === "pdf" && file.note ? ` · ${file.note.split(";")[0]}` : ""}
          </span>
        </span>
        {(file.kind === "image" || file.kind === "pdf") && (
          <a className="ai-icon-btn" href={url} target="_blank" rel="noopener noreferrer" title="Open full size">
            {Icon.expand()}
          </a>
        )}
      </figcaption>
    </figure>
  );
}

/** A value in a change preview: images and PDFs that would go on the site are shown, not just named. */
function DiffValue({ value, className }: { value: unknown; className: string }) {
  const values = Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : [value];
  const media = values.filter((v) => typeof v === "string" && (MEDIA_IMAGE.test(v) || MEDIA_PDF.test(v))) as string[];
  if (!media.length) return <span className={className}>{show(value)}</span>;
  return (
    <span className={`${className} ai-diff-media`}>
      {media.map((src) =>
        MEDIA_IMAGE.test(src) ? (
          <a key={src} href={src} target="_blank" rel="noopener noreferrer" title="Open full size">
            <img src={src} alt="" loading="lazy" />
          </a>
        ) : (
          <a key={src} href={src} target="_blank" rel="noopener noreferrer" className="ai-diff-pdf">
            {Icon.file()} View PDF
          </a>
        ),
      )}
    </span>
  );
}

function readNumber(key: string, fallback: number) {
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

// ---------- the sidebar ----------

export function Assistant(props: { onChanged: () => void; ownerName?: string }) {
  if (IS_CAPTURE) return null;
  return <AssistantSidebar {...props} />;
}

function AssistantSidebar({ onChanged, ownerName = "" }: { onChanged: () => void; ownerName?: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  // The editing side is offered only to the owner: on this computer, through the lock button or a ?edit link, or once unlocked.
  const [ownerAccess, setOwnerAccess] = useState(IS_LOCAL || IS_EDIT_LINK || !!sessionStorage.getItem(SHOWN_KEY) || !!localStorage.getItem(SHOWN_KEY));
  const [shown, setShown] = useState(ownerAccess);
  const [collapsed, setCollapsed] = useState(() => {
    const saved = localStorage.getItem(COLLAPSED_KEY);
    return saved === null ? window.innerWidth <= 1180 || !ownerAccess : saved === "1";
  });
  const [width, setWidth] = useState(() => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, readNumber(WIDTH_KEY, 400))));
  const [resizing, setResizing] = useState(false);
  const [view, setView] = useState<View>(() => {
    const saved = sessionStorage.getItem(VIEW_KEY) as View | null;
    if (saved && (saved === "ask" || ownerAccess)) return saved;
    return ownerAccess ? "chat" : "ask";
  });
  const [askKey, setAskKey] = useState(0);
  const [password, setPassword] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<{ key: number; text: string; files: StoredFile[] }[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const conversationRef = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const refreshStatus = useCallback(() => {
    return api<Status>("/api/assistant/status")
      .then((next) => {
        setStatus(next);
        if (next.unlocked) {
          setShown(true);
          setOwnerAccess(true);
          localStorage.setItem(SHOWN_KEY, "1");
        } else if (next.visitor_chat) setShown(true);
        if (!next.visitor_chat) setView((current) => (current === "ask" ? "chat" : current));
        return next;
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    refreshStatus();
    function onKey(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "e") {
        event.preventDefault();
        setShown(true);
        setCollapsed((current) => !current);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refreshStatus]);

  useEffect(() => {
    if (ownerAccess) sessionStorage.setItem(SHOWN_KEY, "1");
  }, [ownerAccess]);

  useEffect(() => {
    sessionStorage.setItem(VIEW_KEY, view);
  }, [view]);

  useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    localStorage.setItem(WIDTH_KEY, String(width));
  }, [width]);

  // Make room for the sidebar so it never covers the page.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--ai-dock", shown ? `${collapsed ? RAIL_WIDTH : width}px` : "0px");
    document.body.classList.toggle("ai-docked", shown);
    document.body.classList.toggle("ai-resizing", resizing);
    return () => {
      document.body.classList.remove("ai-docked", "ai-resizing");
      root.style.removeProperty("--ai-dock");
    };
  }, [shown, collapsed, width, resizing]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [items, progress, view]);

  useEffect(() => {
    if (!collapsed && view === "chat" && status?.unlocked) textRef.current?.focus();
  }, [collapsed, view, status?.unlocked]);

  function startResize(event: ReactPointerEvent) {
    event.preventDefault();
    setResizing(true);
    const move = (e: PointerEvent) => setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, window.innerWidth - e.clientX)));
    const stop = () => {
      setResizing(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  }

  function handleError(err: unknown): string {
    if (err instanceof ApiError && err.status === 401) {
      setStatus((current) => (current ? { ...current, unlocked: false } : current));
      return "The assistant locked itself. Enter your password again.";
    }
    return err instanceof Error ? err.message : "Something went wrong";
  }

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setUnlockError("");
    try {
      await api("/api/assistant/unlock", { method: "POST", body: JSON.stringify({ password }) });
      setPassword("");
      await refreshStatus();
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : "Could not unlock");
    }
  }

  async function lock() {
    abortRef.current?.abort();
    setQueue([]);
    await api("/api/assistant/lock", { method: "POST" }).catch(() => undefined);
    setItems([]);
    conversationRef.current = null;
    setConversationId(null);
    setView("chat");
    await refreshStatus();
  }

  function newChat() {
    abortRef.current?.abort();
    setQueue([]);
    setItems([]);
    conversationRef.current = null;
    setConversationId(null);
    setAttachments([]);
    setView("chat");
    setCollapsed(false);
  }

  async function openConversation(id: number) {
    try {
      const data = await api<{ id: number; items: Item[] }>(`/api/assistant/conversations/${id}`);
      abortRef.current?.abort();
      setQueue([]);
      setItems(data.items);
      conversationRef.current = id;
      setConversationId(id);
      setView("chat");
    } catch (err) {
      setItems([{ kind: "error", text: handleError(err) }]);
    }
  }

  async function showHistory() {
    setView("history");
    setCollapsed(false);
    try {
      setConversations(await api<Conversation[]>("/api/assistant/conversations"));
    } catch (err) {
      handleError(err);
    }
  }

  async function showMemory() {
    setView("memory");
    setCollapsed(false);
    try {
      const [nextMemories, nextFiles] = await Promise.all([api<Memory[]>("/api/assistant/memories"), api<StoredFile[]>("/api/assistant/files")]);
      setMemories(nextMemories);
      setFiles(nextFiles);
    } catch (err) {
      handleError(err);
    }
  }

  // ---------- files ----------

  async function attach(list: FileList | File[]) {
    for (const file of Array.from(list)) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setAttachments((current) => [...current, { key, name: file.name || "pasted image" }]);
      const body = new FormData();
      body.append("file", file, file.name || "pasted-image.png");
      try {
        const stored = await api<StoredFile>("/api/assistant/files", { method: "POST", body });
        setAttachments((current) => current.map((item) => (item.key === key ? { ...item, file: stored } : item)));
      } catch (err) {
        const message = handleError(err);
        setAttachments((current) => current.map((item) => (item.key === key ? { ...item, error: message } : item)));
      }
    }
  }

  function onPaste(event: ClipboardEvent) {
    const pasted = Array.from(event.clipboardData.files);
    if (pasted.length) {
      event.preventDefault();
      attach(pasted);
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (status?.unlocked && event.dataTransfer.files.length) {
      setView("chat");
      attach(event.dataTransfer.files);
    }
  }

  // ---------- chat ----------

  /** Send what is in the message box. While a reply is still coming, the message waits in a queue. */
  function send(event?: FormEvent) {
    event?.preventDefault();
    const ready = attachments.filter((item) => item.file).map((item) => item.file!);
    const message = text.trim();
    if (!message && !ready.length) return;
    if (attachments.some((item) => !item.file && !item.error)) return;
    setText("");
    setAttachments([]);
    if (textRef.current) textRef.current.style.height = "auto";
    if (busy) setQueue((current) => [...current, { key: Date.now() + Math.random(), text: message, files: ready }]);
    else run(message, ready);
  }

  // When a reply finishes, send the next queued message.
  useEffect(() => {
    if (busy || !queue.length) return;
    const [next, ...rest] = queue;
    setQueue(rest);
    run(next.text, next.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, queue]);

  function stop() {
    abortRef.current?.abort();
  }

  async function run(message: string, ready: StoredFile[]) {
    setItems((current) => [...current, { kind: "user", text: message, files: ready }]);
    setBusy(true);
    setProgress("Thinking…");
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        signal: controller.signal,
        body: JSON.stringify({ conversation_id: conversationRef.current, text: message, file_ids: ready.map((file) => file.id) }),
      });
      if (!response.ok || !response.body) {
        let detail = response.statusText;
        try {
          detail = (await response.json()).detail || detail;
        } catch {
          /* no json body */
        }
        throw new ApiError(response.status, detail);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";
        for (const chunk of chunks) {
          const line = chunk.split("\n").find((part) => part.startsWith("data: "));
          if (line) handleEvent(JSON.parse(line.slice(6)));
        }
      }
    } catch (err) {
      if (controller.signal.aborted) setItems((current) => [...current, { kind: "tool", name: "stop", text: "Stopped. You can send a new message." }]);
      else setItems((current) => [...current, { kind: "error", text: handleError(err) }]);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
      setProgress("");
    }
  }

  function handleEvent(event: { type: string; name?: string; text?: string; conversation_id?: number; proposal?: Proposal; file?: StoredFile }) {
    if (event.type === "conversation" && event.conversation_id) {
      conversationRef.current = event.conversation_id;
      setConversationId(event.conversation_id);
    }
    else if (event.type === "status") setProgress(event.text || "");
    else if (event.type === "text") setItems((current) => [...current, { kind: "assistant", text: event.text || "" }]);
    else if (event.type === "tool") setItems((current) => [...current, { kind: "tool", name: event.name, text: event.text || "" }]);
    else if (event.type === "file" && event.file) setItems((current) => [...current, { kind: "file", file: event.file! }]);
    else if (event.type === "error") setItems((current) => [...current, { kind: "error", text: event.text || "" }]);
    else if (event.type === "proposal" && event.proposal) setItems((current) => [...current, { kind: "proposal", proposal: event.proposal! }]);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  function replaceProposal(next: Proposal) {
    setItems((current) => current.map((item) => (item.kind === "proposal" && item.proposal.id === next.id ? { kind: "proposal", proposal: next } : item)));
  }

  async function act(proposal: Proposal, action: "apply" | "discard" | "undo", changePassword: string) {
    try {
      const next = await api<Proposal>(`/api/assistant/proposals/${proposal.id}/${action}`, {
        method: "POST",
        body: JSON.stringify({ password: changePassword }),
      });
      replaceProposal(next);
      if (next.status === "applied" || next.status === "undone") onChanged();
      return "";
    } catch (err) {
      return handleError(err);
    }
  }

  if (!shown) return null;

  const pending = items.filter((item) => item.kind === "proposal" && item.proposal.status === "pending").length;
  const unlocked = !!status?.unlocked;

  // Group consecutive tool notes into one "activity" block.
  const rendered: ReactNode[] = [];
  let activity: { name?: string; text: string }[] = [];
  const flushActivity = (key: string) => {
    if (!activity.length) return;
    rendered.push(
      <div key={key} className="ai-activity">
        {activity.map((step, i) => (
          <div key={i} className="ai-step">
            <span className="ai-step-icon">{toolIcon(step.name)}</span>
            <span>{step.text}</span>
          </div>
        ))}
      </div>,
    );
    activity = [];
  };
  items.forEach((item, index) => {
    if (item.kind === "tool") {
      activity.push(item);
      return;
    }
    flushActivity(`a-${index}`);
    if (item.kind === "proposal") rendered.push(<ProposalCard key={`p-${item.proposal.id}`} proposal={item.proposal} askPassword={!!status?.password_every_change} onAct={act} />);
    else if (item.kind === "user")
      rendered.push(
        <div key={index} className="ai-turn ai-turn-user">
          <div className="ai-bubble">
            {item.text}
            {item.files.length > 0 && (
              <div className="ai-files">
                {item.files.map((file, i) =>
                  typeof file === "object" && file.kind === "image" ? (
                    <a key={i} href={fileUrl(file)} target="_blank" rel="noopener noreferrer" className="ai-thumb" title={file.name}>
                      <img src={fileUrl(file)} alt={file.name} loading="lazy" />
                    </a>
                  ) : (
                    <span key={i} className="ai-file">{Icon.file()} {typeof file === "object" ? file.name : String(file)}</span>
                  ),
                )}
              </div>
            )}
          </div>
        </div>,
      );
    else if (item.kind === "file")
      rendered.push(
        <div key={index} className="ai-turn ai-turn-file">
          <FilePreview file={item.file} />
        </div>,
      );
    else if (item.kind === "assistant")
      rendered.push(
        <div key={index} className="ai-turn ai-turn-assistant">
          <span className="ai-avatar">{Icon.spark(14)}</span>
          <Markdown text={item.text} />
        </div>,
      );
    else
      rendered.push(
        <div key={index} className="ai-alert">
          {Icon.alert()}
          <span>{item.text}</span>
          {index === items.length - 1 && !busy && conversationRef.current && (
            <button type="button" className="ai-retry" onClick={() => run(RETRY_TEXT, [])}>
              Try again
            </button>
          )}
        </div>,
      );
  });
  flushActivity("a-end");

  if (collapsed) {
    return (
      <aside className="ai-rail" aria-label="Shongshkar assistant (collapsed)">
        <button type="button" className="ai-rail-btn ai-rail-main" onClick={() => setCollapsed(false)} aria-label="Open Shongshkar" title="Open Shongshkar (Ctrl/Cmd+Shift+E)">
          {Icon.spark(18)}
          {pending > 0 && <span className="ai-rail-badge">{pending}</span>}
        </button>
        {unlocked && view !== "ask" && (
          <>
            <button type="button" className="ai-rail-btn" onClick={newChat} title="New chat">{Icon.plus()}</button>
            <button type="button" className="ai-rail-btn" onClick={showHistory} title="History">{Icon.history()}</button>
            <button type="button" className="ai-rail-btn" onClick={showMemory} title="Memory and files">{Icon.memory()}</button>
          </>
        )}
        <span className="ai-rail-label" onClick={() => setCollapsed(false)}>Shongshkar</span>
        <span className={unlocked ? "ai-dot on" : "ai-dot"} title={unlocked ? "Unlocked" : "Locked"} />
        {busy && <span className="ai-rail-busy" title={progress} />}
      </aside>
    );
  }

  return (
    <aside
      className={`ai-panel${dragging ? " dragging" : ""}`}
      style={{ width }}
      aria-label="Shongshkar assistant"
      onDragOver={(event) => {
        event.preventDefault();
        if (unlocked && view !== "ask") setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="ai-resize" onPointerDown={startResize} title="Drag to resize" />

      <header className="ai-header">
        <span className="ai-logo">{Icon.spark(16)}</span>
        <div className="ai-title">
          <strong className="ai-brand-name">Shongshkar</strong>
          <span>
            <span className={unlocked ? "ai-dot on" : "ai-dot"} />
            {!status ? "Connecting…" : view === "ask" ? "Ask about this site" : unlocked ? status.model : "Locked"}
          </span>
        </div>
        <div className="ai-header-actions">
          {view === "ask" && (
            <button
              type="button"
              className="ai-icon-btn"
              title="New chat"
              onClick={() => {
                sessionStorage.removeItem(ASK_KEY);
                sessionStorage.removeItem(ASK_ID_KEY);
                setAskKey((key) => key + 1);
              }}
            >
              {Icon.plus()}
            </button>
          )}
          {!ownerAccess && status && (
            <button
              type="button"
              className="ai-icon-btn"
              aria-label="Edit this site (owner only)"
              title="Edit this site (owner only)"
              onClick={() => {
                setOwnerAccess(true);
                setView("chat");
              }}
            >
              {Icon.lock()}
            </button>
          )}
          {unlocked && view !== "ask" && (
            <>
              <button type="button" className="ai-icon-btn" onClick={newChat} title="New chat">{Icon.plus()}</button>
              <button type="button" className="ai-icon-btn" onClick={lock} title="Lock">{Icon.lock()}</button>
            </>
          )}
          <button type="button" className="ai-icon-btn" onClick={() => setCollapsed(true)} title="Collapse (Ctrl/Cmd+Shift+E)">{Icon.collapse()}</button>
        </div>
      </header>

      {ownerAccess && status && (status.visitor_chat || unlocked) && (
        <nav className="ai-tabs" aria-label="Assistant sections">
          {status.visitor_chat && (
            <button type="button" className={view === "ask" ? "on" : ""} onClick={() => setView("ask")} title="What visitors see: answers from the site, no password">
              {Icon.chat()} Ask
            </button>
          )}
          <button type="button" className={view === "chat" ? "on" : ""} onClick={() => setView("chat")} title="Change the site (needs the password)">
            {unlocked ? Icon.spark(14) : Icon.lock()} Edit
          </button>
          {unlocked && <button type="button" className={view === "history" ? "on" : ""} onClick={showHistory}>{Icon.history()} History</button>}
          {unlocked && <button type="button" className={view === "memory" ? "on" : ""} onClick={showMemory}>{Icon.memory()} Memory</button>}
        </nav>
      )}

      {!status ? (
        <div className="ai-center"><p className="ai-muted">Connecting to the server…</p></div>
      ) : view === "ask" ? (
        <VisitorChat key={askKey} ownerName={ownerName} />
      ) : !unlocked ? (
        <form className="ai-unlock" onSubmit={unlock}>
          <span className="ai-unlock-icon">{Icon.lock()}</span>
          <h2>Unlock <span className="ai-brand-name">Shongshkar</span></h2>
          <p>Enter your site password to edit the site by chatting. It stays unlocked on this browser for a while.</p>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" autoFocus />
          {unlockError && <p className="ai-error">{unlockError}</p>}
          <button type="submit" className="ai-btn ai-btn-primary">Unlock</button>
        </form>
      ) : !status.configured ? (
        <div className="ai-center"><p className="ai-muted">Add OPENROUTER_API_KEY to the .env file in the project folder and restart the backend.</p></div>
      ) : view === "history" ? (
        <div className="ai-scroll ai-list">
          {conversations.length === 0 && <p className="ai-muted">No conversations yet.</p>}
          {conversations.map((item) => (
            <div key={item.id} className={conversationId === item.id ? "ai-row on" : "ai-row"}>
              <button type="button" className="ai-row-main" onClick={() => openConversation(item.id)}>
                <span className="ai-row-title">{item.title}</span>
                <span className="ai-row-sub">{new Date(item.updated_at + "Z").toLocaleString()}</span>
              </button>
              <button
                type="button"
                className="ai-icon-btn ai-danger"
                title="Delete conversation"
                onClick={() =>
                  api(`/api/assistant/conversations/${item.id}`, { method: "DELETE" }).then(() => {
                    if (conversationId === item.id) newChat();
                    showHistory();
                  })
                }
              >
                {Icon.trash()}
              </button>
            </div>
          ))}
        </div>
      ) : view === "memory" ? (
        <div className="ai-scroll ai-list">
          <h3 className="ai-section-title">Remembered</h3>
          {memories.length === 0 && <p className="ai-muted">Nothing yet. Tell it a lasting preference, like “keep summaries to one sentence”.</p>}
          {memories.map((item) => (
            <div key={item.id} className="ai-row">
              <span className="ai-row-main static"><span className="ai-row-title wrap">{item.text}</span></span>
              <button type="button" className="ai-icon-btn ai-danger" title="Forget" onClick={() => api(`/api/assistant/memories/${item.id}`, { method: "DELETE" }).then(showMemory)}>
                {Icon.trash()}
              </button>
            </div>
          ))}
          <h3 className="ai-section-title">Files</h3>
          {files.length === 0 && <p className="ai-muted">No files yet. Drop images, PDFs, code or a project ZIP into the chat.</p>}
          {files.map((item) => (
            <div key={item.id} className="ai-row">
              <span className="ai-row-icon">{Icon.file()}</span>
              <span className="ai-row-main static">
                <span className="ai-row-title">{item.name}</span>
                <span className="ai-row-sub">#{item.id} · {item.kind} · {item.size_kb} KB{item.note ? ` · ${item.note}` : ""}</span>
              </span>
              <button type="button" className="ai-icon-btn ai-danger" title="Delete file" onClick={() => api(`/api/assistant/files/${item.id}`, { method: "DELETE" }).then(showMemory)}>
                {Icon.trash()}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="ai-scroll ai-thread" ref={listRef}>
            {items.length === 0 ? (
              <div className="ai-welcome">
                <span className="ai-welcome-mark">{Icon.spark(22)}</span>
                <h2>Hi, I'm <span className="ai-brand-name">Shongshkar</span>. What would you like to change?</h2>
                <p>Describe an edit, ask a question, or drop in a file. Nothing changes until you approve it.</p>
                <div className="ai-suggestions">
                  {SUGGESTIONS.map((suggestion) => (
                    <button key={suggestion} type="button" onClick={() => { setText(suggestion); textRef.current?.focus(); }}>
                      {suggestion}
                    </button>
                  ))}
                </div>
                <p className="ai-meta">
                  Web search: {status.web_search === "wikipedia" ? "Wikipedia only (add a search key in .env for the full web)" : status.web_search}
                </p>
              </div>
            ) : (
              rendered
            )}
            {busy && (
              <div className="ai-thinking">
                <span className="ai-typing"><i /><i /><i /></span>
                {progress || "Working…"}
              </div>
            )}
          </div>

          <form className="ai-composer" onSubmit={send}>
            {queue.length > 0 && (
              <div className="ai-queue">
                <span className="ai-queue-label">Queued · sends when the current reply finishes</span>
                {queue.map((entry) => (
                  <div key={entry.key} className="ai-queue-item">
                    <span>{entry.text || entry.files.map((file) => file.name).join(", ")}</span>
                    <button type="button" className="ai-icon-btn" title="Remove from queue" onClick={() => setQueue((current) => current.filter((other) => other.key !== entry.key))}>
                      {Icon.close()}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="ai-input">
              {attachments.length > 0 && (
                <div className="ai-files">
                  {attachments.map((item) => (
                    <span key={item.key} className={item.error ? "ai-file bad" : item.file ? "ai-file" : "ai-file loading"} title={item.error || item.file?.note || "Uploading…"}>
                      {item.error ? Icon.alert() : Icon.file()} {item.name}
                      <button type="button" aria-label="Remove" onClick={() => setAttachments((current) => current.filter((other) => other.key !== item.key))}>
                        {Icon.close()}
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <textarea
                ref={textRef}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
                placeholder="Message Shongshkar…"
                rows={1}
                onInput={(event) => {
                  const el = event.currentTarget;
                  el.style.height = "auto";
                  el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
                }}
              />
              <div className="ai-input-bar">
                <button type="button" className="ai-icon-btn" onClick={() => fileInput.current?.click()} title="Attach files">
                  {Icon.clip()}
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) => {
                    if (event.target.files) attach(event.target.files);
                    event.target.value = "";
                  }}
                />
                <span className="ai-hint">{busy ? "You can keep typing. Messages wait until this reply finishes." : "Enter to send · Shift+Enter for a new line"}</span>
                {busy && (
                  <button type="button" className="ai-stop" onClick={stop} title="Stop this reply">
                    <span aria-hidden="true" />
                  </button>
                )}
                <button
                  type="submit"
                  className="ai-send"
                  disabled={(!text.trim() && !attachments.some((item) => item.file)) || attachments.some((item) => !item.file && !item.error)}
                  title={busy ? "Queue this message" : "Send"}
                >
                  {Icon.send()}
                </button>
              </div>
            </div>
          </form>
        </>
      )}

      {dragging && (
        <div className="ai-drop">
          {Icon.download()}
          <span>Drop files to attach</span>
        </div>
      )}
    </aside>
  );
}

function ProposalCard({
  proposal,
  askPassword,
  onAct,
}: {
  proposal: Proposal;
  askPassword: boolean;
  onAct: (proposal: Proposal, action: "apply" | "discard" | "undo", password: string) => Promise<string>;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function run(action: "apply" | "discard" | "undo") {
    setPending(true);
    setError(await onAct(proposal, action, password));
    setPassword("");
    setPending(false);
  }

  const needsPassword = askPassword && (proposal.status === "pending" || proposal.status === "applied");
  const count = proposal.preview.length;

  return (
    <section className={`ai-card ${proposal.status}`}>
      <header className="ai-card-head">
        <span>{Icon.edit()} {count === 1 ? "1 proposed change" : `${count} proposed changes`}</span>
        <span className={`ai-pill ${proposal.status}`}>{proposal.status === "applied" && Icon.check()}{STATUS_LABEL[proposal.status] || proposal.status}</span>
      </header>
      <div className="ai-card-body">
        {proposal.preview.map((item, index) => (
          <div key={index} className="ai-change">
            <div className="ai-change-title">
              <span className={`ai-action ${item.action}`}>{ACTION_LABEL[item.action] || item.action}</span>
              {item.section && <span className="ai-tag">{item.section}</span>}
              <span className="ai-change-name">{item.title}</span>
            </div>
            {item.changes.length > 0 && (
              <dl className="ai-diff">
                {item.changes.map((change, i) => (
                  <div key={i} className="ai-diff-row">
                    <dt>{change.field}</dt>
                    <dd>
                      {item.action !== "create" && change.before !== null && change.before !== undefined && change.before !== "" && (
                        <DiffValue value={change.before} className="ai-old" />
                      )}
                      <DiffValue value={change.after} className="ai-new" />
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        ))}
        {proposal.error && <p className="ai-error">Could not apply: {proposal.error}</p>}
        {error && <p className="ai-error">{error}</p>}
      </div>
      {(proposal.status === "pending" || proposal.status === "applied") && (
        <footer className="ai-card-foot">
          {needsPassword && <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" />}
          {proposal.status === "pending" ? (
            <>
              <button type="button" className="ai-btn ai-btn-ghost" disabled={pending} onClick={() => run("discard")}>Discard</button>
              <button type="button" className="ai-btn ai-btn-primary" disabled={pending || (needsPassword && !password)} onClick={() => run("apply")}>
                {Icon.check()} Apply
              </button>
            </>
          ) : (
            <button type="button" className="ai-btn ai-btn-ghost" disabled={pending || (needsPassword && !password)} onClick={() => run("undo")}>
              Undo
            </button>
          )}
        </footer>
      )}
    </section>
  );
}
