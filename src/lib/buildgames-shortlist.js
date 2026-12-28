/* The finalists of The Build Games, from src/data/buildgames-shortlist.json
   (an array of {rank, entryId, name, product, handle, demoUrl, oneLine,
   ...}). The results page and the winner tiles on the game page join it
   with lib/buildgames-results.js by entry key. */
import FILE from '../data/buildgames-shortlist.json' with { type: 'json' };

// Entry key: the stable id the results name an entry by. The file may carry
// an entryId; otherwise the name, slugified. Never the rank, which can move.
export function entryKey(entry) {
  const id = typeof entry?.entryId === 'string' ? entry.entryId.trim() : '';
  if (id) return id.toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
  const name = String(entry?.name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return name;
}

const cleanText = (v, max) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, '').trim().slice(0, max) : '';

const cleanUrl = (v) => {
  if (typeof v !== 'string') return '';
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
};

/* The shortlist as the pages use it: one clean object per entry, in rank
   order, keys unique. Anything the file carries beyond these fields is
   ignored. Throws on an entry the pages cannot show, so a bad file fails the
   tests. */
export function normaliseShortlist(raw) {
  if (!Array.isArray(raw)) throw new Error('shortlist: expected an array');
  const seen = new Set();
  const entries = raw.map((e, i) => {
    const key = entryKey(e);
    const name = cleanText(e?.name, 80);
    if (!key || !name) throw new Error(`shortlist: entry ${i} has no usable name`);
    if (seen.has(key)) throw new Error(`shortlist: duplicate entry key ${key}`);
    seen.add(key);
    const demoUrl = cleanUrl(e?.demoUrl);
    if (!demoUrl) throw new Error(`shortlist: entry ${key} has no demo url`);
    return {
      key,
      rank: Number.isInteger(e?.rank) ? e.rank : i + 1,
      name,
      // What the pages lead with: the product, falling back to the entrant.
      product: cleanText(e?.product, 80) || name,
      handle: cleanText(e?.handle, 40).replace(/^@/, ''),
      demoUrl,
      oneLine: cleanText(e?.oneLine, 200),
    };
  });
  return entries.sort((a, b) => a.rank - b.rank);
}

let cache;
export const shortlist = () => (cache ??= normaliseShortlist(FILE));
