import { productsWithPage } from './apps.js';

/* Fixed 301s: paths that never were pages but are linked from outside,
   shorter names of a comparison page,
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
  '/compare/grok-bot-vs-muse': '/compare/grok-bot-vs-meta-muse',
  '/compare/muse-vs-grok-bot': '/compare/grok-bot-vs-meta-muse',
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

/* Free plans that replace fewer than two paid apps besides their own product:
   no page of their own, the app's page describes the plan. An entry only works
   while the tool has no page, so the page is back once it has two apps again. */
export const OWN_PLAN_REDIRECTS = {
  '/alternative/airtable-free': '/airtable',
  '/alternative/discord-free': '/discord-nitro',
  '/alternative/kumospace-free': '/kumospace',
  '/alternative/netlify-free': '/netlify',
  '/alternative/photopea-free': '/photopea-premium',
  '/alternative/raycast-free': '/raycast-pro',
  '/alternative/superhuman-docs-free': '/coda',
};

const ownPlanTarget = (path, products) =>
  Object.hasOwn(OWN_PLAN_REDIRECTS, path) && !products().some((p) => path === `/alternative/${p.slug}`) ? OWN_PLAN_REDIRECTS[path] : null;

const closedTarget = (path, now) => {
  const closing = Object.hasOwn(CLOSING_REDIRECTS, path) ? CLOSING_REDIRECTS[path] : null;
  return closing && new Date(now).toISOString().slice(0, 10) > closing.after ? closing.to : null;
};

/* The Location for a listed path (with or without a trailing slash), query
   kept, for GET and HEAD only; null otherwise. */
export function pathRedirectTarget(method, url, now = Date.now(), products = productsWithPage) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const target = Object.hasOwn(PATH_REDIRECTS, path) ? PATH_REDIRECTS[path] : closedTarget(path, now) ?? ownPlanTarget(path, products);
  return target ? target + url.search : null;
}
