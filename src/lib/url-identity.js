/* What counts as the same link, and the same site, when people submit URLs.
   Used by The Build Games (lib/buildgames.js). */

/* Canonical form for dedupe: lowercase host, no fragment, sorted value-bearing
   query, no trailing "?" — so evil.com/?2, evil.com/#x and evil.com// collapse
   into one row (audit H4). Query is rebuilt via URLSearchParams so the stored
   URL is RE-ENCODED, not left in decoded form — otherwise the URL we screen
   could differ from the one we publish (audit N1). */
export function canonicalUrl(u) {
  const c = new URL(u.href);
  c.hash = '';
  c.hostname = c.hostname.toLowerCase();
  c.pathname = c.pathname.replace(/\/+/g, '/').replace(/\/+$/, '') || '/';
  const sp = new URLSearchParams();
  for (const [k, v] of [...c.searchParams.entries()].filter(([, v]) => v !== '').sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    sp.append(k, v);
  }
  const q = sp.toString();
  c.search = q ? `?${q}` : '';
  return c.href;
}

/* Hosting suffixes where the registrable unit is one label DEEPER than the
   last two labels — either multi-label public suffixes (co.uk) or shared
   platforms where every user owns a subdomain (*.vercel.app). For these the
   block unit is "<one label>.<suffix>" so blocking one project's host does
   NOT blanket-block every sibling on the platform. Not the full PSL — the
   common cases vibe-coders actually ship on, extendable as needed. */
const SHARED_SUFFIXES = new Set([
  // free/app hosting one label per user
  'vercel.app', 'netlify.app', 'pages.dev', 'workers.dev', 'github.io',
  'gitlab.io', 'herokuapp.com', 'web.app', 'firebaseapp.com', 'onrender.com',
  'fly.dev', 'railway.app', 'up.railway.app', 'surge.sh', 'glitch.me',
  'replit.app', 'repl.co', 'streamlit.app', 'deno.dev', 'cloudflareaccess.com',
  // common multi-label public suffixes
  'co.uk', 'org.uk', 'me.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp',
  'co.in', 'co.za', 'com.br', 'com.mx', 'com.sg',
]);

/* The unit we block on, computed identically when STORING and when CHECKING
   so a bare exact-match lookup catches apex + every subdomain of a blocked
   registrable domain (audit H4). evil.com, www.evil.com and deep.sub.evil.com
   all collapse to "evil.com"; foo.vercel.app collapses to "foo.vercel.app"
   (siblings unaffected). */
export function registrableHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const labels = host.split('.');
  if (labels.length <= 2) return host;
  for (let i = 1; i < labels.length - 1; i += 1) {
    if (SHARED_SUFFIXES.has(labels.slice(i).join('.'))) {
      return labels.slice(i - 1).join('.');
    }
  }
  return labels.slice(-2).join('.');
}
