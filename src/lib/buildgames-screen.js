/* Screening for a submitted Build Games link. Anyone can submit one, so it
   runs through hardened primitives: parsePublicUrl + the DNS-pinned safeFetch
   walk (no SSRF), a favicon pulled from the page we actually land on, and a
   Safe Browsing check on the FINAL url that fails CLOSED (unreachable /
   API-down → held). */
import { parsePublicUrl } from './builds.js';
import { xAvatarUrl } from './sponsors.js';
import { safeFetch } from './safe-fetch.js';
import { checkUrl, safeBrowsingOn, uncheckedAllowed } from './safe-browsing.js';

const FETCH_BYTES = 262144;
const FETCH_TIMEOUT = 8000;
const screenHop = (raw) => parsePublicUrl(raw, { maxLen: 500 });

/* Every name="value" in the page, in order: where it starts, where it ends, the value. */
function attributes(html, name) {
  const quote = /["']/g;
  return [...html.matchAll(new RegExp(`${name}\\s*=\\s*["']`, 'gi'))].flatMap((m) => {
    const from = m.index + m[0].length;
    quote.lastIndex = from;
    const close = quote.exec(html);
    return close ? [{ start: m.index, end: close.index + 1, value: html.slice(from, close.index) }] : [];
  });
}

/* In the first <link> that has one of `firsts` and, later in the same tag, one
   of `seconds`: the last such pair. All lists are in page order. */
function pairInLink(html, firsts, seconds) {
  // The next ">" at or after a place; the places asked for only move forward.
  const tagEnd = () => {
    let at = -1;
    return (from) => {
      if (at < from) at = html.indexOf('>', from);
      if (at < 0) at = Infinity;
      return at;
    };
  };
  const links = [...html.matchAll(/<link/gi)].map((m) => m.index);
  const [endOfLink, endOfFirst, endAfterFirst] = [tagEnd(), tagEnd(), tagEnd()];
  let link = 0;
  let second = 0;
  let found = null;
  for (const first of firsts) {
    const tag = endOfFirst(first.start);
    if (found && tag !== found.tag) break;
    while (link < links.length && endOfLink(links[link]) < tag) link += 1;
    // At least one character stands between "<link" and the attribute.
    if (!(links[link] + '<link'.length < first.start)) continue;
    const end = endAfterFirst(first.end);
    while (second < seconds.length && seconds[second].start < end) second += 1;
    const last = seconds[second - 1];
    if (last?.start > first.end) found = { tag, first, second: last };
  }
  return found;
}

/* The address in <link rel="icon|shortcut icon|apple-touch-icon" href="...">,
   either attribute first, or null. */
export function iconHref(html) {
  const icons = attributes(html, 'rel').filter((a) => /icon/i.test(a.value));
  const hrefs = attributes(html, 'href').filter((a) => a.value.length >= 1 && a.value.length <= 500);
  return pairInLink(html, icons, hrefs)?.second.value ?? pairInLink(html, hrefs, icons)?.first.value ?? null;
}

/* Fetch the page (SSRF-safe), report the url we landed on, whether we reached
   a definitive destination, and the best favicon URL we can find. */
async function fetchSiteFavicon(url) {
  const out = { reached: false, ok2xx: false, finalUrl: url, faviconUrl: null };
  const res = await safeFetch(url, {
    screen: screenHop,
    maxBytes: FETCH_BYTES,
    timeoutMs: FETCH_TIMEOUT,
    maxHops: 3,
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
  });
  if (!res) return out;
  out.reached = true;
  out.ok2xx = res.status >= 200 && res.status < 300;
  out.finalUrl = res.finalUrl;
  if (!res.body || !res.contentType.includes('html')) {
    // No HTML to parse — try the conventional /favicon.ico at the origin.
    out.faviconUrl = originFavicon(res.finalUrl);
    return out;
  }
  const relIcon = iconHref(res.body.toString('utf8'));
  if (relIcon) {
    try {
      const resolved = parsePublicUrl(new URL(relIcon, res.finalUrl.href).href, { maxLen: 500 });
      if (resolved) out.faviconUrl = resolved.href;
    } catch {
      /* malformed icon href — fall through to origin favicon */
    }
  }
  if (!out.faviconUrl) out.faviconUrl = originFavicon(res.finalUrl);
  return out;
}

function originFavicon(u) {
  const guess = parsePublicUrl(`${u.origin}/favicon.ico`, { maxLen: 500 });
  return guess ? guess.href : null;
}

/* Full screen of a raw submitted link string. Returns:
   { ok, verdict, finalUrl (URL), faviconUrl (string|null), reason }
   verdict: 'ok' | 'held' | 'reject'
   - reject → bad URL, don't create anything (400 to the user)
   - held   → created but not displayed until a human clears it
   - ok     → clears screening; displays once it has cleared money */
export async function screenSubmission(rawLink) {
  const url = parsePublicUrl(rawLink);
  if (!url) return { ok: false, verdict: 'reject', reason: 'needs a public https link' };

  const site = await fetchSiteFavicon(url);

  // Reachability + a 2xx are basic validity checks, independent of Safe
  // Browsing: a link that never reached a definitive public destination (dead
  // site, or an internal host the SSRF guard refused) OR that answered non-2xx
  // (404 / error / a bare redirect that didn't resolve to a page) is held —
  // a paid #1 spot must not point at a dead link (audit M7).
  if (!site.reached) {
    return { ok: true, verdict: 'held', finalUrl: url, faviconUrl: null, reason: 'link unreachable, pending review' };
  }
  if (!site.ok2xx) {
    return { ok: true, verdict: 'held', finalUrl: site.finalUrl, faviconUrl: null, reason: 'link did not return a live page (non-2xx), pending review' };
  }

  let verdict = 'ok';
  let reason = null;
  if (safeBrowsingOn()) {
    const sb = await checkUrl(site.finalUrl.href);
    if (sb === 'unknown') {
      verdict = 'held';
      reason = 'safe-browsing: check unavailable, pending review';
    } else if (sb) {
      verdict = 'held';
      reason = `safe-browsing: ${sb.join(', ')}`;
    }
  } else if (!uncheckedAllowed()) {
    // Gate unarmed and not explicitly opted out: fail CLOSED. This is the
    // belt to assertSafeBrowsingReady()'s braces — even a caller that forgot
    // the assert can never list a link that was never malware-screened (H1).
    verdict = 'held';
    reason = 'safe-browsing: gate not armed, pending review';
  }
  // X/Twitter profile links: the page favicon is just the X logo — use the
  // profile picture instead. Computed on the FINAL url (so shorteners that
  // land on a profile get it too) and fed through the same self-host pipeline
  // as any favicon, so nothing is hotlinked on the board.
  const avatar = xAvatarUrl(site.finalUrl);
  return { ok: true, verdict, finalUrl: site.finalUrl, faviconUrl: avatar ?? site.faviconUrl, reason };
}
