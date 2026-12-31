/* Pages whose URL or content is private: kept out of the index and out of
   analytics. One list for both readers: Base.astro (robots meta, no analytics
   script) and analytics.js.js (its event filter). */
export const PRIVATE_PATHS = [
  '/admin',
  '/account',
  '/sponsor/details',
  '/sponsor/stats',
  '/studies/p/',
  '/thebuildgames/details',
  '/thebuildgames/entry',
];

// Tested against a full URL or a bare path. A `t` or `token` parameter counts
// too, also on the 404 that a mistyped path produces. Written out into
// /analytics.js as is.
export const PRIVATE_URL = new RegExp(`^(?:(?:[a-z]+://[^/?#]+)?(?:${PRIVATE_PATHS.join('|')})|[^?#]*[?#](?:[^]*[?#&])?(?:t|token)=)`, 'i');

export const isPrivateUrl = (url) => PRIVATE_URL.test(String(url));
