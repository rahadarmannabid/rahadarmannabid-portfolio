"""Web tools for the assistant: search, read a page, download a file.

Safety: only public http(s) addresses are allowed. Every address (including each redirect) is
resolved first, and anything that points at this computer or a private network is refused, so a
page can't trick the assistant into reading local services. Downloads go to private storage and
are never run.
"""

import asyncio
import ipaddress
import re
import socket
from html import unescape
from html.parser import HTMLParser
from pathlib import PurePosixPath
from urllib.parse import unquote, urljoin, urlparse

import httpx
from ddgs import DDGS
from ddgs.exceptions import DDGSException
from sqlalchemy.orm import Session

from ..database import BRAVE_SEARCH_API_KEY, TAVILY_API_KEY
from . import files

USER_AGENT = "Mozilla/5.0 (compatible; PortfolioSiteAssistant/1.0)"
TIMEOUT = httpx.Timeout(30.0, connect=10.0)
MAX_PAGE_BYTES = 3 * 1024 * 1024
MAX_REDIRECTS = 5
PAGE_CHARS = 12000

CONTENT_TYPE_SUFFIX = {
    "application/pdf": ".pdf",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "application/zip": ".zip",
    "application/x-zip-compressed": ".zip",
    "text/plain": ".txt",
    "text/markdown": ".md",
    "text/csv": ".csv",
    "application/json": ".json",
    "text/html": ".html",
    "application/x-bibtex": ".bib",
}


class WebError(ValueError):
    def __init__(self, message: str, status: int = 0):
        super().__init__(message)
        self.status = status


def search_provider() -> str:
    if TAVILY_API_KEY:
        return "tavily"
    if BRAVE_SEARCH_API_KEY:
        return "brave"
    return "free"


def _free_search(query: str, limit: int) -> list[dict]:
    """The whole web without a key: ddgs asks several public search engines. They may refuse when asked too often."""
    found: list[dict] = []
    for engine in ("yahoo", "brave", "auto"):  # the ones that answer most reliably first
        try:
            answer = DDGS(timeout=10).text(query, max_results=limit + 4, backend=engine)
            found = [r for r in answer if r.get("href", "").startswith(("http://", "https://"))][:limit]  # ads have no real address
        except DDGSException:
            if engine == "auto":
                raise
        if found:
            break
    return [{"title": r.get("title", ""), "url": r.get("href", ""), "snippet": (r.get("body") or "")[:400]} for r in found]


async def search_images(query: str, limit: int = 10) -> dict:
    """Pictures from the whole web, each with the page it is on. Needs no key."""
    query = (query or "").strip()
    if not query:
        raise WebError("Give something to search for.")
    try:
        found = await asyncio.to_thread(lambda: DDGS(timeout=10).images(query, max_results=limit))
    except DDGSException as err:
        raise WebError(f"Image search did not work just now ({err}). Use web_search without images and look at the pages' own images.")
    return {
        "provider": "free",
        "query": query,
        "images": [{"url": r.get("image", ""), "title": (r.get("title") or "")[:150], "page": r.get("url", ""), "size": f"{r.get('width')}x{r.get('height')}"} for r in found],
    }


# ---------- address checks ----------


async def _check_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise WebError("Only http:// and https:// web addresses can be opened.")
    host = parsed.hostname
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise WebError(f"Could not find the website {host}.")
    for info in infos:
        address = ipaddress.ip_address(info[4][0].split("%")[0])
        if not address.is_global:
            raise WebError(f"{host} points to a private or local network address, which is not allowed.")
    return parsed.geturl()


async def _get(url: str, max_bytes: int) -> tuple[str, httpx.Response, bytes]:
    """GET a public URL, checking every redirect. Returns (final url, response, body)."""
    current = await _check_url(url)
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=False, headers={"User-Agent": USER_AGENT}) as client:
        for _ in range(MAX_REDIRECTS + 1):
            try:
                async with client.stream("GET", current) as response:
                    if response.is_redirect:
                        location = response.headers.get("location")
                        if not location:
                            raise WebError("The website sent a redirect with no address.")
                        current = await _check_url(urljoin(current, location))
                        continue
                    if response.status_code >= 400:
                        hint = {
                            403: " The site blocks automated access.",
                            429: " The site is rate-limiting requests.",
                            401: " The page needs a login.",
                        }.get(response.status_code, "")
                        raise WebError(f"The website answered with error {response.status_code}.{hint}", response.status_code)
                    declared = int(response.headers.get("content-length") or 0)
                    if declared > max_bytes:
                        raise WebError(f"That file is {declared // (1024 * 1024)} MB, over the {max_bytes // (1024 * 1024)} MB limit.")
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body.extend(chunk)
                        if len(body) > max_bytes:
                            raise WebError(f"That file is over the {max_bytes // (1024 * 1024)} MB limit.")
                    return current, response, bytes(body)
            except httpx.TimeoutException:
                raise WebError("The website took too long to answer.")
            except httpx.HTTPError as err:
                raise WebError(f"Could not load the page: {err}")
    raise WebError("Too many redirects.")


# ---------- search ----------


async def search(query: str, limit: int = 6) -> dict:
    query = (query or "").strip()
    if not query:
        raise WebError("Give something to search for.")
    provider = search_provider()
    if provider == "free":
        try:
            return {"provider": provider, "query": query, "results": await asyncio.to_thread(_free_search, query, limit)}
        except DDGSException:
            provider = "wikipedia"  # better than nothing
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, headers={"User-Agent": USER_AGENT}) as client:
            if provider == "tavily":
                response = await client.post(
                    "https://api.tavily.com/search",
                    headers={"Authorization": f"Bearer {TAVILY_API_KEY}"},
                    json={"query": query, "max_results": limit},
                )
                response.raise_for_status()
                results = [
                    {"title": r.get("title", ""), "url": r.get("url", ""), "snippet": (r.get("content") or "")[:400]}
                    for r in response.json().get("results", [])
                ]
            elif provider == "brave":
                response = await client.get(
                    "https://api.search.brave.com/res/v1/web/search",
                    params={"q": query, "count": limit},
                    headers={"X-Subscription-Token": BRAVE_SEARCH_API_KEY, "Accept": "application/json"},
                )
                response.raise_for_status()
                results = [
                    {"title": r.get("title", ""), "url": r.get("url", ""), "snippet": _strip_tags(r.get("description", ""))[:400]}
                    for r in (response.json().get("web") or {}).get("results", [])
                ]
            else:
                response = await client.get(
                    "https://en.wikipedia.org/w/api.php",
                    params={"action": "query", "list": "search", "srsearch": query, "format": "json", "srlimit": limit},
                )
                response.raise_for_status()
                results = [
                    {
                        "title": r["title"],
                        "url": "https://en.wikipedia.org/wiki/" + r["title"].replace(" ", "_"),
                        "snippet": _strip_tags(r.get("snippet", "")),
                    }
                    for r in response.json().get("query", {}).get("search", [])
                ]
    except httpx.HTTPStatusError as err:
        if err.response.status_code in {401, 403, 422}:
            raise WebError(f"The {provider} search key was refused. Check it in .env.")
        if err.response.status_code == 429:
            raise WebError(f"The {provider} search limit was reached. Try again later.")
        raise WebError(f"Search failed with error {err.response.status_code}.")
    except httpx.HTTPError as err:
        raise WebError(f"Search failed: {err}")
    out: dict = {"provider": provider, "query": query, "results": results}
    if provider == "wikipedia":
        out["note"] = "The free web search did not answer just now, so these are from Wikipedia only. Try again later in this request, or open a likely address with fetch_url."
    return out


# ---------- reading pages ----------


class _TextExtractor(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "template", "iframe", "head", "nav"}
    MAIN = {"main", "article"}
    BLOCK = {"p", "div", "section", "article", "br", "li", "ul", "ol", "tr", "table", "h1", "h2", "h3", "h4", "h5", "h6", "header", "footer", "blockquote", "pre", "dd", "dt"}

    def __init__(self, base: str):
        super().__init__(convert_charrefs=True)
        self.base = base
        self.parts: list[str] = []
        self.links: list[dict] = []
        self.images: list[dict] = []
        self.title = ""
        self._skip = 0
        self._in_title = False
        self._href: str | None = None
        self._link_text: list[str] = []
        self.main_parts: list[str] = []
        self._main = 0

    def _emit(self, text: str) -> None:
        self.parts.append(text)
        if self._main:
            self.main_parts.append(text)

    def _image(self, src: str | None, about: str) -> None:
        src = (src or "").strip()
        if not src or src.startswith("data:") or len(self.images) >= 200:
            return
        url = urljoin(self.base, src)
        if urlparse(url).scheme in {"http", "https"} and all(image["url"] != url for image in self.images):
            self.images.append({"url": url, "about": " ".join(about.split())[:150]})

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta" and (values.get("property") or values.get("name")) in {"og:image", "twitter:image"}:
            self._image(values.get("content"), "the page's main picture")
        if tag == "img" and not {values.get("width"), values.get("height")} & {"0", "1"}:  # not a tracking pixel
            # pages that load pictures while scrolling keep the real address in data-src or srcset
            srcset = (values.get("srcset") or values.get("data-srcset") or "").strip()
            largest = srcset.split(", ")[-1].split()[0] if srcset else ""
            src = values.get("src") or ""
            self._image(values.get("data-src") or (src if not src.startswith("data:") else "") or largest, values.get("alt") or values.get("title") or "")
        if tag in self.MAIN or dict(attrs).get("role") == "main":
            self._main += 1
        if tag == "title":
            self._in_title = True
        if tag in self.SKIP:
            self._skip += 1
        if tag in self.BLOCK:
            self._emit("\n")
        if tag in {"h1", "h2", "h3"}:
            self._emit("## ")
        if tag == "li":
            self._emit("- ")
        if tag == "a":
            href = dict(attrs).get("href")
            if href and not href.startswith(("#", "javascript:", "mailto:")):
                self._href = urljoin(self.base, href)
                self._link_text = []

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag in self.SKIP and self._skip:
            self._skip -= 1
        if tag in self.BLOCK:
            self._emit("\n")
        if tag in self.MAIN and self._main:
            self._main -= 1
        if tag == "a" and self._href:
            text = " ".join("".join(self._link_text).split())
            if len(self.links) < 300:
                self.links.append({"text": text[:100], "url": self._href})
            self._href = None

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self._skip:
            return
        self._emit(data)
        if self._href:
            self._link_text.append(data)

    def text(self) -> str:
        main = "".join(self.main_parts)
        # Prefer the page's main content when it has a real amount of text; otherwise use everything.
        raw = main if len(main.strip()) > 500 else "".join(self.parts)
        lines = [" ".join(line.split()) for line in raw.splitlines()]
        lines = [line for line in lines if line not in {"-", "##", "## -"}]
        return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def _strip_tags(value: str) -> str:
    return unescape(re.sub(r"<[^>]+>", "", value or ""))


def _rank_links(links: list[dict]) -> list[dict]:
    """Put links to files (PDFs, images, archives) first, drop duplicates, keep it short."""
    seen, files_first, others = set(), [], []
    for link in links:
        if link["url"] in seen:
            continue
        seen.add(link["url"])
        suffix = PurePosixPath(urlparse(link["url"]).path).suffix.lower()
        (files_first if suffix in {".pdf", ".zip", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bib"} else others).append(link)
    return (files_first + others)[:60]


async def fetch_page(url: str, offset: int = 0) -> dict:
    final, response, body = await _get(url, MAX_PAGE_BYTES)
    content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type and not (content_type.startswith("text/") or content_type in {"application/json", "application/xhtml+xml", "application/xml"}):
        return {
            "url": final,
            "content_type": content_type,
            "note": "This address is a file, not a page. Use download_file to save it, then read_file to read it.",
        }
    text_body = body.decode(response.encoding or "utf-8", errors="replace")
    if "html" in content_type or "<html" in text_body[:500].lower():
        parser = _TextExtractor(final)
        parser.feed(text_body)
        title, text, links, images = " ".join(parser.title.split()), parser.text(), _rank_links(parser.links), parser.images
    else:
        title, text, links, images = "", text_body, [], []
    offset = max(0, int(offset or 0))
    result: dict = {"url": final, "title": title, "total_chars": len(text), "offset": offset, "text": text[offset : offset + PAGE_CHARS]}
    if offset + PAGE_CHARS < len(text):
        result["next_offset"] = offset + PAGE_CHARS
    if offset == 0 and links:
        result["links"] = links
    if offset == 0 and images:
        # described pictures first: they are the likeliest to be of someone or something
        result["images"] = sorted(images, key=lambda image: not image["about"])[:40]
    if not text.strip():
        result["note"] = "No readable text: the page may need JavaScript to show its content. Try another source."
    return result


# ---------- downloading ----------


def _filename(final: str, response: httpx.Response, wanted: str | None) -> str:
    name = (wanted or "").strip()
    if not name:
        disposition = response.headers.get("content-disposition", "")
        match = re.search(r"filename\*?=(?:UTF-8'')?\"?([^\";]+)", disposition, re.I)
        name = unquote(match.group(1)) if match else unquote(PurePosixPath(urlparse(final).path).name)
    name = name or "download"
    content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
    suffix = CONTENT_TYPE_SUFFIX.get(content_type)
    if not files.kind_for(name) and suffix:
        name = f"{PurePosixPath(name).stem or 'download'}{suffix}"
    return name


async def download(db: Session, url: str, filename: str | None = None):
    final, response, body = await _get(url, files.MAX_ZIP)
    name = _filename(final, response, filename)
    if name.lower().endswith((".html", ".htm")):
        raise WebError("That address is a web page. Use fetch_url to read it; download_file is for files such as PDFs, images and ZIPs.")
    try:
        row = files.save_upload(db, name, body)
    except files.FileError as err:
        raise WebError(f"Downloaded {name}, but it can't be stored: {err}")
    row.note = (row.note + "; " if row.note else "") + f"from {final}"[:400]
    db.commit()
    return row
