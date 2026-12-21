/* One URL per page: a page path that ends in a slash ("/moz-pro/") answers
   with one 301 to the same path without it, query string kept. Used by
   src/middleware.js right after the origin check, before any render.

   Left alone (the request is served exactly as before):
   - any method but GET and HEAD, so no form post or provider callback is
     ever bounced;
   - the root, and paths that do not end in a slash;
   - everything under /api/ (webhooks, checkout, sign-in callbacks), the
     PostHog proxy and Astro's own asset routes;
   - the private pages that carry tokens or sessions (admin, sponsor details
     and stats, Build Games details/entry/judging, account, sign-in, study
     previews). They are noindex; Base.astro strips the slash from their
     canonical instead. */

const SKIP =
  /^\/(api|ph|_astro|_image|_server-islands|admin|account|signin|sponsor\/details|sponsor\/stats|thebuildgames\/(details|entry|judging)|studies\/p)(\/|$)/;

/* The Location for a trailing-slash twin, or null to serve the request as
   is. `url` is a URL (Astro's context.url). */
export function trailingSlashTarget(method, url) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const path = url.pathname;
  if (path === '/' || !path.endsWith('/')) return null;
  if (SKIP.test(path)) return null;
  const bare = path.replace(/\/+$/, '');
  // Never a Location a browser could read as another host ("//x", "/\x").
  if (!/^\/[^/\\]/.test(bare)) return null;
  return bare + url.search;
}

/* The canonical path: the root as is, any other path without trailing
   slashes, and never more than one leading slash (so the canonical URL can
   only ever be on this site). */
export function canonicalPath(pathname) {
  return pathname.replace(/^\/+/, '/').replace(/(.)\/+$/, '$1');
}
