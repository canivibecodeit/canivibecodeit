/* /llms.txt: the site in short, as markdown (format: llmstxt.org). Every number,
   file, price and term comes from the code the pages use; none is typed here. */
import { appsWithAlternativesPage, VERDICTS } from './apps.js';
import { winnersAnnounced } from './buildgames-results.js';
import { livePairs } from './compare.js';
import { buildGamesLive, buildsLive, studiesLive } from './flags.js';
import { DATA_URL, FILES, LICENSE_URL, lastChecked, numbers } from './open-data.js';
import { offerDescription, SPONSOR_URL, STEPS, terms } from './sponsor-offer.js';
import { LIMITS } from './sponsors.js';

const SITE = 'https://canivibecodeit.com';
const link = (name, path, note) => `- [${name}](${SITE}${path}): ${note}`;
const lines = (...list) => list.filter(Boolean).join('\n');

export function llmsText(board) {
  const d = numbers();
  const n = (v) => v.toLocaleString('en-US');
  const verdicts = Object.values(VERDICTS).map((v) => `${v.label} (${v.sub})`).join(', ');
  const open = board.open.map((s) => s.id);
  const example = appsWithAlternativesPage()[0].slug;

  return `# Can I Vibecode It?

> For each of ${n(d.apps)} paid apps: can an AI coding agent build a version that replaces it for one person? With the verdict, the prompt to try and what you lose by leaving. Free to read, no account needed.

The verdicts are ${verdicts}. Newest check of the data: ${lastChecked()}.

## Main pages

${lines(
  link('All apps', '/', 'every app with its verdict and price'),
  link('One app', `/${example}`, 'verdict, prompt, plans and free alternatives of one app; the address is the name of the app'),
  link('Free alternatives of one app', `/${example}/alternatives`, 'free and open-source replacements of one app'),
  link('Alternatives', '/alternatives', 'all free and open-source alternatives'),
  link('Categories', '/categories', 'the apps by category'),
  livePairs().length > 0 && link('Compare', '/compare', 'rival apps side by side'),
  link('Best vibe coding tools', '/best-vibe-coding-tools', 'the tools to build with, their plans and limits'),
  buildsLive() && link('Builds', '/builds', 'what people built, with their prompts'),
  studiesLive() && link('Studies', '/studies', 'longer tests of single apps'),
  buildGamesLive() && winnersAnnounced() && link('The Build Games', '/thebuildgames/results', 'results of the build contest'),
  link('Submit an app', '/submit', 'name a paid app that is missing'),
)}

## Open data

Free to use under the [MIT license](${LICENSE_URL}). What each column means: ${DATA_URL}

${Object.entries(FILES).flatMap(([key, f]) =>
  ['csv', 'json'].map((ext) => `- [${f.title}, ${ext.toUpperCase()}](${DATA_URL}/${key}.${ext}): ${n(d[key])} rows, ${f.what}`)
).join('\n')}

## Sponsor slots

${offerDescription()} Board and checkout: ${SPONSOR_URL}

Open now: ${open.length > 0 ? open.join(', ') : 'none'} (${open.length} of ${board.slots.length}).

How to buy:

${STEPS.map((s, i) => `${i + 1}. ${s.head}: ${s.body}`).join('\n')}

- Every open slot on the board has its own button. It opens Stripe Checkout, which asks for an email address, a card and a billing address.
- After payment Stripe leads back to a form: product name (up to ${LIMITS.name} characters), one line (up to ${LIMITS.tagline}), a link. The same form is usually linked in the email that follows the payment.
- If the page after payment does not load, look in that mailbox before you pay again. A second payment for the same slot is refunded. A payment for another slot buys a second slot.

Terms: ${terms()}

Questions: hello@canivibecodeit.com
`;
}
