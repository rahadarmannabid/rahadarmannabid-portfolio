import { FormEvent, useState } from "react";
import { api } from "../api";
import { CalendarCheckIcon, ChatIcon, SendIcon } from "./icons";
import { RichText } from "./RichText";

const REASONS = ["Research collaboration", "Study participation", "Mentoring / advice", "Something else"];

export function ContactCard({
  blurb,
  calendlyUrl,
  labLogo,
  universityLogo,
}: {
  blurb: string;
  calendlyUrl: string;
  labLogo: string;
  universityLogo: string;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = {
      name: String(data.get("name") || ""),
      email: String(data.get("email") || ""),
      reason: String(data.get("reason") || REASONS[0]),
      message: String(data.get("message") || ""),
    };
    setPending(true);
    setError("");
    try {
      await api("/api/messages", {
        method: "POST",
        body: JSON.stringify(fields),
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your message");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="contact" aria-labelledby="contact-h">
      <span className="contact-bar" aria-hidden="true" />
      <div className="contact-copy">
        <h2 id="contact-h" className="sr">
          Get in touch
        </h2>
        <p>
          <RichText text={blurb} />
        </p>
        <div className="contact-actions">
          <a
            className="btn btn-solid"
            href={calendlyUrl || "#"}
            onClick={(event) => {
              if (!calendlyUrl) event.preventDefault();
            }}
            {...(calendlyUrl ? { target: "_blank", rel: "noreferrer" } : {})}
          >
            <CalendarCheckIcon />
            Book a <em>Meeting</em> on Calendly
          </a>
          <button
            type="button"
            className="btn btn-ghost"
            aria-expanded={open}
            onClick={() => {
              setOpen((value) => !value);
              setSent(false);
            }}
          >
            <ChatIcon />
            Send a Message
          </button>
        </div>
      </div>
      <div className="logos">
        <div className="logo-round">{labLogo ? <img src={labLogo} alt="Lab logo" /> : "LAB LOGO"}</div>
        <div className="logo-rect">{universityLogo ? <img src={universityLogo} alt="University logo" /> : <>UNIV.<br />LOGO</>}</div>
      </div>
      {open &&
        (sent ? (
          <p className="sent">Thanks! Your message has been sent. I'll get back to you soon.</p>
        ) : (
          <form onSubmit={onSubmit}>
            <div className="form-grid">
              <label>
                Name
                <input name="name" required placeholder="Your name" />
              </label>
              <label>
                Email
                <input name="email" type="email" required placeholder="you@example.com" />
              </label>
              <label>
                Reason
                <select name="reason" defaultValue={REASONS[0]}>
                  {REASONS.map((reason) => (
                    <option key={reason}>{reason}</option>
                  ))}
                </select>
              </label>
              <label className="wide">
                Message
                <textarea name="message" required rows={4} placeholder="What would you like to talk about?" />
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-solid" type="submit" disabled={pending}>
                <SendIcon />
                {pending ? "Sending…" : "Send message"}
              </button>
            </div>
          </form>
        ))}
    </section>
  );
}
