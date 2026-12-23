/* Fixed 301s: paths that never were pages but are linked from outside,
   pages of tools that left the directory or changed their name, and categories that were folded into
   a larger one.
   The validator refuses an app slug that is on this list, so a redirect can
   never hide an app page. */
export const PATH_REDIRECTS = {
  '/security': '/category/security',
  '/alternative/adobe-express': '/alternative/adobe-express-free',
  '/alternative/freshsales-free': '/pipedrive/alternatives',
  '/alternative/glide-free': '/glide',
  '/alternative/notebooklm': '/alternative/gemini-notebook',
  '/alternative/tabby': '/github-copilot/alternatives',
  '/alternative/huly': '/linear/alternatives',
  '/scite-ai': '/scite',
  '/category/cron': '/category/monitoring',
  '/category/docs-databases': '/category/notes-knowledge',
  '/category/link-in-bio': '/category/website-builder',
  '/category/publishing': '/category/newsletter',
  '/category/qr-codes': '/category/analytics',
  '/category/screenshots': '/category/screen-recording',
  '/category/uptime': '/category/monitoring',
  '/category/waitlists': '/category/forms',
};

/* Product pages of free picks that close (closesOn in data/apps): the page
   works until the end of `after` (UTC) and leads to `to` from the next day on,
   the alternatives page of the most searched app it stood on. */
export const CLOSING_REDIRECTS = {
  '/alternative/microsoft-to-do': { after: '2027-06-30', to: '/todoist/alternatives' },
};

const closedTarget = (path, now) => {
  const closing = Object.hasOwn(CLOSING_REDIRECTS, path) ? CLOSING_REDIRECTS[path] : null;
  return closing && new Date(now).toISOString().slice(0, 10) > closing.after ? closing.to : null;
};

/* The Location for a listed path (with or without a trailing slash), query
   kept, for GET and HEAD only; null otherwise. */
export function pathRedirectTarget(method, url, now = Date.now()) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const target = Object.hasOwn(PATH_REDIRECTS, path) ? PATH_REDIRECTS[path] : closedTarget(path, now);
  return target ? target + url.search : null;
}
