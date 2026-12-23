/* The icon file of a free pick, by the host of its address; null when we have
   none (the card then shows a letter tile). Two products link
   to their repository, where the host would give GitHub's logo: they keep
   their own. */
import { existsSync } from 'node:fs';

const OWN_ICON = {
  'https://github.com/duixcom/Duix-Avatar': 'duix.com',
  'https://github.com/elie222/inbox-zero': 'getinboxzero.com',
};

export function altIconPath(url) {
  let host = OWN_ICON[url];
  try {
    host ??= new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  const file = `/icons/alt/${host}.png`;
  return existsSync(`public${file}`) ? file : null;
}
