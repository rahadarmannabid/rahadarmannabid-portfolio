"""Screenshots of the site, taken with the Chrome installed on this computer (through Playwright).

A screenshot can show the site as it is, or as it would look with the assistant's proposed changes:
for that, the page loads /api/site with a short-lived preview token that applies the changes in a
transaction that is always rolled back, so nothing is saved.
"""

import secrets
import time

from ..database import SITE_URL

VIEWPORTS = {
    "desktop": {"width": 1280, "height": 800},
    "tablet": {"width": 820, "height": 1100},
    "mobile": {"width": 390, "height": 844},
}
TAB_LABELS = {
    "pubs": "Publications",
    "recog": "Recognitions",
    "proj": "Projects",
    "team": "Team",
    "course": "Courses",
    "hobby": "Hobbies",
}
MAX_FULL_HEIGHT = 5000
TOKEN_SECONDS = 120

# token -> (operations, expiry time). Kept in memory only.
_PREVIEWS: dict[str, tuple[list[dict], float]] = {}


class ScreenshotError(Exception):
    pass


def preview_token(operations: list[dict]) -> str:
    now = time.time()
    for key in [k for k, (_ops, expiry) in _PREVIEWS.items() if expiry < now]:
        _PREVIEWS.pop(key, None)
    token = secrets.token_urlsafe(24)
    _PREVIEWS[token] = (operations, now + TOKEN_SECONDS)
    return token


def preview_operations(token: str | None) -> list[dict] | None:
    if not token:
        return None
    entry = _PREVIEWS.get(token)
    if entry is None or entry[1] < time.time():
        return None
    return entry[0]


OUTLINE_JS = r"""() => {
  const root = document.querySelector('.page');
  if (!root) return '';
  const lines = [];
  const sig = (el) => el.tagName.toLowerCase() + [...el.classList].map(c => '.' + c).join('');
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const walk = (el, depth) => {
    if (depth > 10 || lines.length > 220) return;
    const kids = [...el.children].filter(visible);
    let i = 0;
    while (i < kids.length) {
      const k = kids[i]; const s = sig(k);
      let n = 1; while (i + n < kids.length && sig(kids[i + n]) === s) n++;
      const tag = k.tagName.toLowerCase();
      if (['svg', 'path', 'br', 'b', 'i', 'em', 'strong'].includes(tag)) { i += n; continue; }
      if (k.classList.length || ['figure', 'figcaption', 'img', 'ul', 'ol', 'li', 'article', 'section', 'h1', 'h2', 'h3', 'p', 'a', 'button'].includes(tag)) {
        const cs = getComputedStyle(k); let info = '';
        if (cs.display.includes('grid')) info = ` [grid, columns: ${cs.gridTemplateColumns}]`;
        else if (cs.display.includes('flex')) info = ` [flex ${cs.flexDirection}${cs.flexWrap === 'wrap' ? ', wrap' : ''}]`;
        lines.push('  '.repeat(depth) + s + info + (n > 1 ? `  ×${n}` : ''));
        walk(k, depth + 1);
      } else walk(k, depth);
      i += n;
    }
  };
  walk(root, 0);
  return lines.join('\n');
}"""


async def capture(viewport: str = "desktop", tab: str | None = None, full_page: bool = False, preview: str | None = None) -> tuple[bytes, str]:
    """Returns the JPEG and an outline of the page's real CSS classes (for writing custom_css)."""
    try:
        from playwright.async_api import Error as PlaywrightError
        from playwright.async_api import async_playwright
    except ImportError:
        raise ScreenshotError("Screenshots need the playwright package: run pip install -r requirements.txt in backend/.")

    size = VIEWPORTS.get(viewport, VIEWPORTS["desktop"])
    url = f"{SITE_URL.rstrip('/')}/?capture=1" + (f"&preview={preview}" if preview else "")
    try:
        async with async_playwright() as p:
            try:
                browser = await p.chromium.launch(channel="chrome", headless=True)
            except PlaywrightError:
                raise ScreenshotError("Could not start Google Chrome for the screenshot. Is Chrome installed?")
            try:
                page = await browser.new_page(viewport=size, device_scale_factor=1, reduced_motion="reduce")
                try:
                    await page.goto(url, wait_until="networkidle", timeout=25000)
                    await page.wait_for_selector(".page, .load-error", timeout=10000)
                except PlaywrightError:
                    raise ScreenshotError(f"The site did not load at {SITE_URL}. Is the frontend running? (Set SITE_URL in .env if it runs elsewhere.)")
                if await page.locator(".load-error").count():
                    message = (await page.locator(".load-error").first.inner_text()).strip()
                    if preview and "expired" in message.lower():
                        raise ScreenshotError("The preview expired before the screenshot loaded. Try again.")
                    raise ScreenshotError(f"The site showed an error instead of the page: {message[:200]}")
                if tab in TAB_LABELS:
                    button = page.locator(".tabs .tab", has_text=TAB_LABELS[tab])
                    if await button.count() == 0:
                        raise ScreenshotError(f"The {TAB_LABELS[tab]} tab is not shown on the site (it may be hidden).")
                    await button.first.click()
                    # Scroll the tabs to just below the sticky header, whatever its height on this screen size.
                    await page.evaluate(
                        """() => {
                            const tabs = document.querySelector('.tabs');
                            const nav = document.querySelector('.nav-wrap');
                            const offset = (nav ? nav.getBoundingClientRect().bottom : 80) + 12;
                            if (tabs) window.scrollTo(0, tabs.getBoundingClientRect().top + window.scrollY - offset);
                        }"""
                    )
                await page.wait_for_timeout(700)
                outline = await page.evaluate(OUTLINE_JS)
                if full_page:
                    height = min(await page.evaluate("document.documentElement.scrollHeight"), MAX_FULL_HEIGHT)
                    await page.set_viewport_size({"width": size["width"], "height": height})
                    await page.evaluate("window.scrollTo(0, 0)")
                    await page.wait_for_timeout(300)
                return await page.screenshot(type="jpeg", quality=72), outline
            finally:
                await browser.close()
    except ScreenshotError:
        raise
    except Exception as err:  # anything else from the browser
        raise ScreenshotError(f"The screenshot failed: {err}")
