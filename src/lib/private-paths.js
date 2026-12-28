/* Pages whose URL or content is private: kept out of the index and out of
   analytics. One list for both readers: Base.astro (robots meta, no analytics
   script) and analytics.js.js (drops events of a session that reached such a
   page by a soft navigation, with the script already loaded). */
export const PRIVATE_PATHS = [
  '/admin',
  '/account',
  '/sponsor/details',
  '/sponsor/stats',
  '/studies/p/',
  '/thebuildgames/details',
  '/thebuildgames/entry',
  '/thebuildgames/judging',
];

// Tested against a full URL. A token anywhere in the query counts too, also on
// the 404 that a mistyped path produces. Written out into /analytics.js as is.
export const PRIVATE_URL = new RegExp(`^[a-z]+://[^/?#]+(?:${PRIVATE_PATHS.join('|')})|[?#].*token=`, 'i');

export const isPrivateUrl = (url) => PRIVATE_URL.test(String(url));
