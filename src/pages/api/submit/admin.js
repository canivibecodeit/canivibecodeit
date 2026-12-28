/* Runs saved submissions again from /admin/submissions: one by id, or the
   few that have waited longest. Same token as the other admin consoles, from
   the cookie the page sets or the body. Failed attempts are rate limited per
   IP. */
import { rateLimit } from '../../../lib/db.js';
import { clientIp, crossOrigin, json, readBody } from '../../../lib/request.js';
import { isAdmin } from '../../../lib/sponsors.js';
import { rerunSubmissions } from '../../../lib/submissions.js';

export async function POST({ request, clientAddress, cookies }) {
  if (crossOrigin(request)) return json({ error: 'bad origin' }, 403);
  let body;
  try {
    body = await readBody(request);
  } catch {
    return json({ error: 'bad request' }, 400);
  }
  if (!isAdmin(cookies?.get('bg_admin')?.value || body.token)) {
    if (!(await rateLimit(`submitadmin:${clientIp(request, clientAddress)}`, 10, 15 * 60 * 1000))) {
      return json({ error: 'slow down' }, 429);
    }
    return json({ error: 'not found' }, 404);
  }

  const wantsJson = (request.headers.get('content-type') || '').includes('application/json');
  const answer = (message, status = 200) =>
    wantsJson
      ? json(status === 200 ? { ok: true, message } : { error: message }, status)
      : new Response(null, {
          status: 303,
          headers: { Location: `/admin/submissions?msg=${encodeURIComponent(message)}` },
        });

  const run = await rerunSubmissions(body.id ? String(body.id) : null);
  if (run.busy) return answer('a run is still going, give it a few minutes', 409);
  if (run.refused) return answer(`nothing started. GitHub's answer: ${run.refused}`, 502);
  if (run.names.length === 0) return answer('nothing to run', 404);
  return answer(`started: ${run.names.join(', ')}. about a minute each.`);
}
