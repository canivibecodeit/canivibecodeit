/* Tells search engines that take part in IndexNow which pages changed, after a
   deploy. Run by hand with a list of the pages that really changed:

     node scripts/indexnow.mjs changed.txt          prints what it would send
     node scripts/indexnow.mjs changed.txt --send   sends it

   changed.txt holds one page per line, as a path (/moz-pro) or a full address.
   Never the whole site: a list above MAX_URLS is refused. Nothing in the app
   calls this file. The key is public by design: it only proves that whoever
   sends the list can also put a file on this site (public/<key>.txt). */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE = 'https://canivibecodeit.com';
export const ENDPOINT = 'https://api.indexnow.org/indexnow';
export const MAX_URLS = 500;

/* The key: the one file in public/ named <key>.txt that holds its own name. */
export function findKey(dir = 'public') {
  const keys = readdirSync(dir)
    .filter((f) => /^[a-f0-9]{32}\.txt$/.test(f))
    .map((f) => f.slice(0, -4))
    .filter((k) => readFileSync(path.join(dir, `${k}.txt`), 'utf8').trim() === k);
  if (keys.length !== 1) throw new Error(`expected one key file in ${dir}/, found ${keys.length}`);
  return keys[0];
}

/* Lines of a list as addresses on this site: blank lines and # comments out,
   each address once. Throws on anything that is not a page of this site. */
export function readUrls(text) {
  const urls = new Set();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (!line.startsWith('/') && !line.startsWith(`${SITE}/`)) throw new Error(`not a page of ${SITE}: ${line}`);
    const url = new URL(line, SITE);
    if (url.origin !== SITE || url.search || url.hash || url.pathname.startsWith('/api/')) throw new Error(`not a page of ${SITE}: ${line}`);
    urls.add(url.href);
  }
  if (urls.size === 0) throw new Error('the list is empty');
  if (urls.size > MAX_URLS) throw new Error(`${urls.size} pages: send only what changed, at most ${MAX_URLS}`);
  return [...urls];
}

export const payload = (key, urls) => ({
  host: new URL(SITE).host,
  key,
  keyLocation: `${SITE}/${key}.txt`,
  urlList: urls,
});

/* Sends the list. Stops first when the key file is not live yet, or when a
   page on the list does not answer 200 (a wrong address, a redirect). */
export async function submit(urls, key, fetchFn = fetch) {
  const live = await fetchFn(`${SITE}/${key}.txt`);
  if (!live.ok || (await live.text()).trim() !== key) throw new Error('the key file is not live yet; deploy first');
  const wrong = [];
  for (const url of urls) {
    const res = await fetchFn(url, { method: 'HEAD', redirect: 'manual' });
    if (res.status !== 200) wrong.push(`${res.status} ${url}`);
  }
  if (wrong.length) throw new Error(`not sent, these pages do not answer 200:\n${wrong.join('\n')}`);
  const res = await fetchFn(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload(key, urls)),
  });
  if (res.status !== 200 && res.status !== 202) throw new Error(`IndexNow answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.status;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  try {
    if (!file || !existsSync(file)) throw new Error('usage: node scripts/indexnow.mjs <list of changed pages> [--send]');
    const urls = readUrls(readFileSync(file, 'utf8'));
    const key = findKey();
    if (args.includes('--send')) {
      console.log(`IndexNow answered ${await submit(urls, key)} for ${urls.length} pages`);
    } else {
      console.log(`${urls.join('\n')}\n\n${urls.length} pages, nothing sent. Add --send to send them.`);
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
