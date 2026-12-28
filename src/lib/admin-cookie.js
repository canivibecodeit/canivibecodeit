/* The admin pages' sign-in. A right ?token= on the address is kept in an
   HttpOnly cookie and answered with a redirect to the bare path; after that the
   cookie alone opens the page and authorises its forms. Same cookie as
   /admin/thebuildgames and /admin/tap-ad, so one sign-in covers them all. */
import { isAdmin } from './sponsors.js';

const NAME = 'bg_admin';

export const hasAdminCookie = (cookies) => isAdmin(cookies?.get(NAME)?.value);

// For the top of a page: the response to send instead of the page, or null when
// the visitor is signed in. A cookie from before a changed ADMIN_TOKEN gets the
// 404 of a page that doesn't exist; a right ?token= replaces it.
export function adminGate({ url, cookies, redirect }, path) {
  const token = url.searchParams.get('token');
  if (isAdmin(token)) {
    cookies.set(NAME, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 8,
    });
    return redirect(path);
  }
  return hasAdminCookie(cookies) ? null : new Response(null, { status: 404 });
}
