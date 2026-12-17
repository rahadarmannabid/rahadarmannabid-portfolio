import { CSSProperties, useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { matchCounts } from "../search";
import type { Site, TabId, Theme } from "../types";
import { Assistant } from "../components/Assistant";
import { ImageZoom } from "../components/ImageZoom";
import { Blocks } from "../components/Blocks";
import { About } from "../components/About";
import { ContactCard } from "../components/ContactCard";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { ProfileAside } from "../components/ProfileAside";
import { TABS, WorkTabs } from "../components/WorkTabs";

const PALETTE = ["#A8326B", "#1E6E80", "#4F46E5"];
const GENERIC_FONTS = new Set(["serif", "sans-serif", "monospace", "cursive", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "arial", "helvetica", "georgia", "times new roman", "impact", "courier new", "verdana"]);

function visibleTabs(theme: Theme) {
  const order = theme.tab_order?.length ? theme.tab_order : TABS.map((item) => item.id);
  const rest = TABS.map((item) => item.id).filter((id) => !order.includes(id));
  const hidden = new Set(theme.hidden_tabs || []);
  return [...order, ...rest]
    .filter((id) => !hidden.has(id))
    .map((id) => TABS.find((item) => item.id === id)!)
    .filter(Boolean);
}

function themeStyle(theme: Theme, accent: string): CSSProperties {
  const vars: Record<string, string | undefined> = {
    "--accent": accent,
    "--paper": theme.paper,
    "--ink": theme.ink,
    "--muted": theme.muted,
    "--soft": theme.soft,
    "--line": theme.line,
    "--line-2": theme.line,
    "--card": theme.card,
    "--link": theme.link,
    "--font-body": theme.font_body,
    "--font-display": theme.font_display,
    "--font-mono": theme.font_mono,
    "--font-size": theme.font_size ? `${theme.font_size}px` : undefined,
  };
  return Object.fromEntries(Object.entries(vars).filter(([, value]) => value)) as CSSProperties;
}

/** Load a Google Font for each custom font family the theme names (no-op for system fonts). */
function useThemeFonts(theme: Theme | undefined) {
  const families = [theme?.font_body, theme?.font_display, theme?.font_mono]
    .map((value) => value?.split(",")[0].trim().replace(/^["']|["']$/g, ""))
    .filter((name): name is string => !!name && !GENERIC_FONTS.has(name.toLowerCase()));
  const key = families.join("|");
  useEffect(() => {
    for (const family of families) {
      const id = `font-${family.replace(/\W+/g, "-")}`;
      if (document.getElementById(id)) continue;
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@400;600;700&display=swap`;
      document.head.appendChild(link);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export function Home() {
  const [site, setSite] = useState<Site | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<TabId>("pubs");
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("all");
  const [projTopic, setProjTopic] = useState("all");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [accent, setAccent] = useState(PALETTE[0]);

  const load = useCallback((initial: boolean) => {
    const preview = new URLSearchParams(window.location.search).get("preview");
    return api<Site>(preview ? `/api/site?preview=${encodeURIComponent(preview)}` : "/api/site")
      .then((data) => {
        setSite(data);
        document.title = `${data.profile.name} — Portfolio`;
        const theme = data.theme || {};
        const tabs = visibleTabs(theme).map((item) => item.id);
        if (data.profile.accent_mode === "fixed") setAccent(data.profile.accent_color);
        else if (initial) setAccent(PALETTE[Math.floor(Math.random() * PALETTE.length)]);
        setTab((current) => {
          if (initial && theme.default_tab && tabs.includes(theme.default_tab)) return theme.default_tab;
          return tabs.includes(current) ? current : tabs[0] || current;
        });
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    load(true);
  }, [load]);

  // Keep every open page up to date: when the content changes (from the chat or /admin), reload it.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("preview")) return;
    let known = "";
    let stopped = false;
    const check = () => {
      if (document.hidden) return;
      api<{ version: string }>("/api/site/version")
        .then(({ version }) => {
          if (stopped) return;
          if (known && version !== known) load(false);
          known = version;
        })
        .catch(() => undefined);
    };
    check();
    const timer = window.setInterval(check, 20000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [load]);

  useThemeFonts(site?.theme);

  function onQuery(value: string) {
    if (!site) return;
    const trimmed = value.trim().toLowerCase();
    let next = tab;
    if (trimmed) {
      const counts = matchCounts(site, value);
      const current = tab === "pubs" || tab === "proj" || tab === "recog" ? counts[tab] : 0;
      if (current === 0) {
        next = (["pubs", "proj", "recog"] as const).find((key) => counts[key] > 0) || tab;
      }
    }
    setQuery(value);
    setTab(next);
  }

  function onOpenPaper(id: number) {
    setTab("pubs");
    setTopic("all");
    setQuery("");
    setOpen((current) => ({ ...current, [`pub-${id}`]: true }));
    window.setTimeout(() => document.getElementById(`pub-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  if (error) return <p className="load-error">The site could not be loaded. {error}</p>;
  if (!site) return <p className="status">Loading…</p>;

  const theme = site.theme || {};
  const tabs = visibleTabs(theme);

  return (
    <div className="page" style={themeStyle(theme, accent)}>
      {theme.custom_css && <style>{theme.custom_css}</style>}
      <Header profile={site.profile} query={query} onQuery={onQuery} onSearch={() => setTab(tabs.some((item) => item.id === "pubs") ? "pubs" : tab)} />
      <div className="layout-box">
        <div className="layout" id="top">
          <ProfileAside profile={site.profile} socialLinks={site.social_links} news={site.news} showNews={theme.show_news !== false} />
          <main className="main">
            {theme.show_about !== false && <About site={site} onOpenPaper={onOpenPaper} />}
            <Blocks blocks={site.blocks || []} placement="after_about" places={site.hobbies} />
            {theme.show_contact !== false && (
              <ContactCard
                blurb={site.profile.contact_blurb}
                calendlyUrl={site.profile.calendly_url}
                labLogo={site.profile.lab_logo_path}
                universityLogo={site.profile.university_logo_path}
              />
            )}
            <WorkTabs
              site={site}
              tab={tab}
              setTab={setTab}
              query={query}
              topic={topic}
              setTopic={setTopic}
              projTopic={projTopic}
              setProjTopic={setProjTopic}
              open={open}
              toggle={(key) => setOpen((current) => ({ ...current, [key]: !current[key] }))}
              onOpenPaper={onOpenPaper}
              tabs={tabs}
            />
          </main>
        </div>
      </div>
      <Footer text={site.profile.footer} />
      <ImageZoom theme={site?.theme} />
      <Assistant onChanged={() => load(false)} ownerName={site?.profile.name || ""} />
    </div>
  );
}
