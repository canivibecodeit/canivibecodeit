/* Fixed 301s: paths that never were pages but are linked from outside, and
   pages of tools that left the directory.
   The validator refuses an app slug that is on this list, so a redirect can
   never hide an app page. */
export const PATH_REDIRECTS = {
  '/security': '/category/security',
  '/alternative/glide-free': '/glide',
  '/alternative/tabby': '/github-copilot/alternatives',
  '/alternative/huly': '/linear/alternatives',
};

/* The Location for a listed path (with or without a trailing slash), query
   kept, for GET and HEAD only; null otherwise. */
export function pathRedirectTarget(method, url) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const target = Object.hasOwn(PATH_REDIRECTS, path) ? PATH_REDIRECTS[path] : null;
  return target ? target + url.search : null;
}
