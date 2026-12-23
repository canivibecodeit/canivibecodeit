/* Fixed 301s: paths that never were pages but are linked from outside,
   pages of tools that left the directory or changed their name, and categories that were folded into
   a larger one.
   The validator refuses an app slug that is on this list, so a redirect can
   never hide an app page. */
export const PATH_REDIRECTS = {
  '/security': '/category/security',
  '/alternative/adobe-express': '/alternative/adobe-express-free',
  '/alternative/freshsales-free': '/alternative/hubspot-free-crm',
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

/* The Location for a listed path (with or without a trailing slash), query
   kept, for GET and HEAD only; null otherwise. */
export function pathRedirectTarget(method, url) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const target = Object.hasOwn(PATH_REDIRECTS, path) ? PATH_REDIRECTS[path] : null;
  return target ? target + url.search : null;
}
