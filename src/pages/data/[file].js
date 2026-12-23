/* The downloads of the open dataset: /data/apps.csv, /data/apps.json, the same
   for plans and picks. Built once per process and served from memory
   (lib/open-data.js). No shared cache keeps a copy and a browser asks again
   each time, so a file is never older than the page that links to it; the
   ETag makes the second request cheap. */
import { dataFile } from '../../lib/open-data.js';
import { overLimit } from '../../lib/flood-guard.js';
import { clientIp } from '../../lib/request.js';

// Far above what a person or a nightly job needs: all six files, ten times
// over, in five minutes.
const LIMIT = { limitRequests: 60, limitWindowMs: 5 * 60 * 1000 };
const seen = new Map();

export function GET({ params, request, clientAddress }) {
  const file = dataFile(params.file);
  if (!file) return new Response('No such file. See https://canivibecodeit.com/data\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

  const wait = overLimit(clientIp(request, clientAddress), Date.now(), LIMIT, seen);
  if (wait) {
    return new Response('Too many downloads. Please try again shortly.\n', {
      status: 429,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': String(wait), 'Cache-Control': 'no-store' },
    });
  }

  const etag = `W/"${file.etag}"`;
  const headers = {
    'Cache-Control': 'private, no-cache',
    ETag: etag,
    Vary: 'Accept-Encoding',
    // Open data: a page or notebook elsewhere may read it directly.
    'Access-Control-Allow-Origin': '*',
    // The page is what a search result should show.
    'X-Robots-Tag': 'noindex',
  };
  const known = (request.headers.get('if-none-match') ?? '').split(',').map((t) => t.trim());
  if (known.includes(etag)) return new Response(null, { status: 304, headers });

  const gzip = /\bgzip\b(?!\s*;\s*q=0(?:\.0*)?\s*(?:,|$))/i.test(request.headers.get('accept-encoding') ?? '');
  const body = gzip ? file.gzip : file.body;
  return new Response(body, {
    headers: {
      ...headers,
      'Content-Type': file.type,
      'Content-Length': String(body.length),
      'Content-Disposition': `attachment; filename="canivibecodeit-${file.name}"`,
      ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
    },
  });
}
