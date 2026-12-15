import { useEffect, useState } from "react";
import { MailIcon, NewsIcon, PaperKindIcon, PinIcon, SchoolIcon, ShieldIcon, TalkIcon } from "./icons";
import type { NewsItem, Profile, SocialLink } from "../types";

function KindIcon({ kind }: { kind: string }) {
  if (kind === "shield") return <ShieldIcon />;
  if (kind === "talk") return <TalkIcon />;
  return <PaperKindIcon />;
}

export function ProfileAside({
  profile,
  socialLinks,
  news,
  showNews = true,
}: {
  profile: Profile;
  socialLinks: SocialLink[];
  news: NewsItem[];
  showNews?: boolean;
}) {
  const photos = profile.photos.filter(Boolean);
  const [photo, setPhoto] = useState(0);
  const [tick, setTick] = useState(0);
  const [photoEpoch, setPhotoEpoch] = useState(0);

  useEffect(() => {
    if (photos.length < 2) return;
    const timer = window.setInterval(() => setPhoto((current) => (current + 1) % photos.length), 5000);
    return () => window.clearInterval(timer);
  }, [photos.length, photoEpoch]);

  useEffect(() => {
    if (news.length < 2) return;
    const timer = window.setInterval(() => setTick((current) => current + 1), 4000);
    return () => window.clearInterval(timer);
  }, [news.length]);

  const count = news.length;
  const start = count ? ((-tick % count) + count) % count : 0;
  const phase = tick % 2 ? "a" : "b";
  const visible = count
    ? [0, 1, 2].map((offset) => {
        const item = news[(start + offset) % count];
        const anim = tick === 0 ? "" : offset === 0 ? `news-in-${phase}` : `news-shift-${phase}`;
        return { item, anim, key: `${tick}-${offset}` };
      })
    : [];

  return (
    <aside className="aside" aria-label="Profile">
      <div className="carousel" role="region" aria-roledescription="carousel" aria-label="Photos">
        <div className="carousel-frame">
          {photos.map((src, index) => (
            <img key={src} src={src} alt={`Photo of ${profile.name} (${index + 1} of ${photos.length})`} style={{ opacity: index === photo ? 1 : 0 }} />
          ))}
        </div>
        <div className="dots">
          {photos.map((_, index) => (
            <button
              key={index}
              type="button"
              className="dot"
              aria-label={`Show photo ${index + 1}`}
              aria-pressed={index === photo}
              onClick={() => {
                setPhoto(index);
                setPhotoEpoch((value) => value + 1);
              }}
            >
              <span style={{ width: index === photo ? 20 : 8, background: index === photo ? "var(--accent)" : "#C9CDD4" }} />
            </button>
          ))}
        </div>
      </div>

      <div className="identity">
        <h1>{profile.name}</h1>
        {profile.role && (
          <p>
            <SchoolIcon />
            {profile.role}
          </p>
        )}
        {profile.location && (
          <p>
            <PinIcon />
            {profile.location}
          </p>
        )}
        {profile.email && (
          <a className="mail" href={`mailto:${profile.email}`}>
            <MailIcon />
            {profile.email}
          </a>
        )}
      </div>

      {socialLinks.length > 0 && (
        <nav className="social" aria-label="Profiles">
          {socialLinks.map((link) => (
            <a
              key={link.id}
              href={link.url || "#"}
              onClick={(event) => {
                if (!link.url) event.preventDefault();
              }}
              {...(link.url ? { target: "_blank", rel: "noreferrer" } : {})}
            >
              {link.icon_path && <img src={link.icon_path} alt="" />}
              {link.label}
            </a>
          ))}
        </nav>
      )}

      {showNews && <section className="news" aria-labelledby="news-h">
        <h2 id="news-h">
          <NewsIcon />
          Latest News
          <span className="live">
            <i aria-hidden="true" />
            LIVE
          </span>
        </h2>
        <ul aria-live="polite">
          {visible.map(({ item, anim, key }) => (
            <li key={key} className={anim}>
              <KindIcon kind={item.kind} />
              <span>
                <time>{item.when_label}</time>
                <span>{item.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>}
    </aside>
  );
}
