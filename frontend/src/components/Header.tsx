import { DownloadIcon, SearchIcon } from "./icons";
import { OptionalLink } from "./RichText";
import type { Profile } from "../types";

export function Header({
  profile,
  query,
  onQuery,
  onSearch,
}: {
  profile: Profile;
  query: string;
  onQuery: (value: string) => void;
  onSearch: () => void;
}) {
  return (
    <div className="nav-wrap">
      <nav className="nav" aria-label="Site">
        <a className="brand" href="#top">
          {profile.site_mark_path ? <img src={profile.site_mark_path} alt="" /> : <span style={{ width: 44, height: 44, borderRadius: 10, background: "#f1f3f6" }} />}
          <span className="brand-title">{profile.site_title}</span>
        </a>
        <form
          className="search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch();
          }}
        >
          <label>
            <SearchIcon width="16" height="16" />
            <span className="sr">Search the site</span>
            <input
              type="search"
              value={query}
              placeholder="Search papers, projects, recognitions…"
              onChange={(event) => onQuery(event.target.value)}
            />
          </label>
          <button type="submit">
            <SearchIcon width="16" height="16" strokeWidth="2.2" />
            Search
          </button>
        </form>
        <div className="nav-side">
          <span className="nav-rule" aria-hidden="true" />
          <OptionalLink href={profile.cv_path} className="cv-link">
            <DownloadIcon width="16" height="16" />
            C.V.
          </OptionalLink>
        </div>
      </nav>
    </div>
  );
}
