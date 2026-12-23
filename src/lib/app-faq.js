/* FAQ answers built from an app's reader-facing fields.

   Rule: the `notes` field is an editor's aside ("Recheck price before
   merge") and is never read for anything a visitor or a crawler sees. */
import { formatLicense, isGone, isOpenSource, isRepurposed, licenseKind, limitedLicense, ownFreePlanPick, partIsOpen, pickLicense, projectText } from './apps.js';
import { listNames } from './plan-facts.js';

const filled = (s) => typeof s === 'string' && s.trim().length > 0;
const endSentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

// The moat tags as they read inside a sentence ("its value lies in ...").
const MOAT_IN_WORDS = {
  'network-effects': 'the people already on it',
  'marketplace-liquidity': 'a marketplace with both buyers and sellers',
  'proprietary-data': 'proprietary data',
  'proprietary-models': 'proprietary models',
  'switching-costs': 'the data and setup its customers already have',
  'integrations': 'maintained integrations',
  'compliance-regulatory': 'compliance work',
  'brand-trust': 'trust in the vendor',
  'scale-infra': 'large-scale infrastructure',
  'hardware': 'hardware',
  'collaboration': 'team collaboration',
  'content-rights': 'licensed content',
  'execution-polish': 'product polish',
};
export const moatWords = (app) => listNames((app.moatTags ?? []).map((t) => MOAT_IN_WORDS[t]).filter(Boolean));

/* The verdict as one sentence that is true and complete when it is quoted
   without the page around it. `where` says where the prompt is. */
export function verdictSentence(app, { where = 'on this page' } = {}) {
  const past = isGone(app) || isRepurposed(app);
  const moats = moatWords(app);
  if (app.verdict === 'yes') {
    return `Yes. An AI coding agent (Claude Code, Codex, Cursor) can build a usable personal replacement for ${app.name} in one session with the prompt ${where}.`;
  }
  if (app.verdict === 'kinda') {
    return `Partly. An AI coding agent can rebuild the core of ${app.name} in a weekend with the prompt ${where}.${moats && ` The original also ${past ? 'relied' : 'relies'} on ${moats}.`}`;
  }
  return `No. AI cannot fully replace ${app.name} today${moats && `, because its value ${past ? 'lay' : 'lies'} in ${moats}`}.`;
}

/* First FAQ answer on a "NOT REALLY" page: the verdict sentence, then why
   people still pay, else the moat note. Null when the app has neither: the
   page and the FAQPage data then leave the question out instead of printing a
   hollow sentence. */
export function noVerdictAnswer(app) {
  const lead = verdictSentence(app);
  if (filled(app.whyPeopleStillPay)) {
    return `${lead} ${endSentence(app.whyPeopleStillPay.trim())} See the honest breakdown above.`;
  }
  if (filled(app.moatNotes)) {
    const note = app.moatNotes.trim();
    // A full sentence stands on its own; a fragment gets a lead-in.
    return /^[A-Z]/.test(note) && /[.!?]$/.test(note)
      ? `${lead} ${note} See the honest breakdown above.`
      : `${lead} What keeps it alive: ${note.replace(/[.!?]+$/, '')}. See the honest breakdown above.`;
  }
  return null;
}

/* "Is there an open-source alternative to X?" Type and licence decide together
   (isOpenSource). "Yes" names open-source picks only. Without one: picks that
   are all known to be closed are called so, a hosted free plan of an open
   product says that (`openCode`), and projects with public code we looked at
   are named with our reason. With a licence nobody recorded, or a
   free pick under an open licence (neither counted nor to be called closed),
   there is nothing true to say about the picks, and the answer is null. */
const CODE_HOST = /^https?:\/\/(?:[\w-]+\.)*(?:github|gitlab|codeberg|sr|sourceforge)\.(?:com|org|ht|net)\b/;
const nameAndText = (p) => `${p.name} (${/[.!?]$/.test(p.desc) ? p.desc : `${p.desc}.`})`;
// The same as whole sentences: "Appsmith (Open-source low-code platform)."
const sentences = (list) => list.map((p) => `${p.name} (${projectText(p).replace(/\.$/, '')}).`).join(' ');
// The product behind a hosted free plan: "Baserow Free" -> "Baserow".
const product = (p) => p.name.replace(/ (?:Free|Starter)$/, '');
const licenseOf = (p) => formatLicense(p.openCode?.license ?? pickLicense(p)).replace(/ \([^()]*\)/g, '');
const nameAndLicense = (p) => `${product(p)} (${licenseOf(p)})`;
const sentence = (s) => `${s[0].toUpperCase()}${s.slice(1)}`;

// Whether a pick's code is open: 'all', 'part', 'limited', 'closed', null (not on record).
function codeOf(p) {
  const o = p.openCode;
  if (o) return licenseKind(o.license) === 'limited' ? 'limited' : o.part ? 'part' : 'all';
  const kind = licenseKind(pickLicense(p));
  return kind === 'open' ? null : kind;
}

export function openSourceAnswer(app, { picks, hasAltPage }) {
  const open = picks.filter(isOpenSource);
  const all = hasAltPage ? ` All ${picks.length} curated free alternatives are at canivibecodeit.com/${app.slug}/alternatives.` : '';
  if (open.length > 0) {
    return `Yes: ${open.slice(0, 3).map(nameAndText).join(' ')}${all} The prompt is for when you want it exactly your way.`;
  }
  const publicCode = (app.priorArt ?? []).filter((p) => CODE_HOST.test(p.url));
  // The product's own code, else the picks' code, decides how the answer opens.
  // A part of it says less than a whole project does, where there is one.
  const ownPlan = ownFreePlanPick(app)?.openCode;
  const own = app.openCode ?? (ownPlan?.part && !picks.length && publicCode.some((p) => !limitedLicense(p)) ? undefined : ownPlan);
  const name = app.name.split(' / ')[0];
  const itself = app.openCode ? name : own && product(ownFreePlanPick(app));
  const ownKind = own && (licenseKind(own.license) === 'limited' ? 'limited' : own.part ? 'part' : 'all');
  const by = (kind) => picks.filter((p) => codeOf(p) === kind);
  const [whole, part, limited, closed] = ['all', 'part', 'limited', 'closed'].map(by);
  const said = [
    ownKind === 'all' && `Yes: ${itself} itself is open source (${licenseOf({ openCode: own })})${own.url ? `, at ${own.url.replace(/^https:\/\//, '')}` : ''}.`,
    ownKind === 'part' && `Only in part: ${partIsOpen(own, own.of === false ? '' : ` of ${itself}`)}.`,
    ownKind === 'limited' && `Not under an open-source licence. The code of ${itself} is public (${licenseOf({ openCode: own })}), under a licence that limits how it may be used.`,
    whole.length > 0 &&
      `${own ? '' : 'Yes, in part: '}${listNames(whole.map(nameAndLicense))} ${whole.length === 1 ? 'is open source; the pick here is its hosted free plan' : 'are open source; the picks here are their hosted free plans'}.`,
    ...part.map((p, i) => `${own || whole.length || i ? sentence(partIsOpen(p.openCode, ` of ${product(p)}`)) : `Only in part: ${partIsOpen(p.openCode, ` of ${product(p)}`)}`}.`),
  ].filter(Boolean);
  if (picks.length > 0) {
    // Its public code is known by the link itself, or by the project of that name in priorArt.
    const rejected = (app.rejectedAlternatives ?? []).filter((p) => filled(p.desc) && (CODE_HOST.test(p.url) || publicCode.some((x) => x.name === p.name))).slice(0, 2);
    const left = rejected.length ? `We looked at ${rejected.length === 1 ? 'this project' : 'these projects'} with public code and left ${rejected.length === 1 ? 'it' : 'them'} out: ${sentences(rejected)}` : '';
    const unknown = picks.some((p) => codeOf(p) == null);
    if (unknown && said.length === 0) return left || null;
    const one = picks.length === 1;
    const others = publicCode.filter((x) => !limited.some((p) => product(p).startsWith(x.name)));
    const why = [
      limited.length > 0 && `The code of ${listNames(limited.map(nameAndLicense))} is public, under a licence that limits how it may be used.`,
      closed.length > 0 && (said.length + limited.length > 0 ? `Closed source: ${listNames(closed.map((p) => p.name))}.` : `The free ${one ? 'pick listed here is' : 'picks listed here are'} closed source: ${listNames(closed.map((p) => p.name))}.`),
      left || (others.length > 0 && `${others.length === 1 ? 'A project' : 'Projects'} with public code to build on: ${sentences(others.slice(0, 2))}`),
    ];
    return [...(said.length ? said : ['Not among the picks on this page.']), ...why.filter(Boolean)].join(' ');
  }
  const openCode = publicCode.filter((p) => !limitedLicense(p));
  if (said.length) return [...said, openCode.length > 0 && `Other projects with open code: ${sentences(openCode)}`].filter(Boolean).join(' ');
  if (publicCode.length > 0 && openCode.length === 0) {
    return `None under an open-source licence. The code of ${listNames(publicCode.map((p) => p.name))} is public, under a licence that limits how it may be used.`;
  }
  return openCode.length > 0
    ? `Yes: ${sentences(openCode)} Using prior art is also vibecoding; the prompt is for when you want it exactly your way.`
    : 'None among the tools we have checked for this page. The prompt on this page is the other way to get a version of your own.';
}
