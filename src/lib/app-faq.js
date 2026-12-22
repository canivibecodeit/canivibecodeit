/* FAQ answers built from an app's reader-facing fields.

   Rule: the `notes` field is an editor's aside ("Recheck price before
   merge") and is never read for anything a visitor or a crawler sees. */
import { formatLicense, isGone, isOpenSource, isRepurposed, licenseKind, pickLicense } from './apps.js';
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

/* "Is there an open-source alternative to X?" The licence on record decides
   (isOpenSource). "Yes" names open-source picks only. Without one: picks that
   are all known to be closed are called so, and projects with public code we
   looked at are named with our reason. With a licence nobody recorded there is
   nothing true to say, and the answer is null. */
const CODE_HOST = /^https?:\/\/(?:[\w-]+\.)*(?:github|gitlab|codeberg|sr|sourceforge)\.(?:com|org|ht|net)\b/;
const nameAndText = (p) => `${p.name} (${p.desc})`;
// The same as whole sentences: "Appsmith (Open-source low-code platform)."
const sentences = (list) => list.map((p) => `${p.name} (${p.desc.replace(/\.$/, '')}).`).join(' ');
const nameAndLicense = (p) => `${p.name} (${formatLicense(pickLicense(p))})`;
// A free plan on the vendor's servers; the code behind it is what is open.
const isHostedPlan = (p) => p.type !== 'open-source' && (p.selfHost === 'hosted' || p.facts?.runs === 'cloud');

export function openSourceAnswer(app, { picks, hasAltPage }) {
  const open = picks.filter(isOpenSource);
  const software = open.filter((p) => !isHostedPlan(p));
  const all = hasAltPage ? ` All ${picks.length} curated free alternatives are at canivibecodeit.com/${app.slug}/alternatives.` : '';
  if (software.length > 0) {
    return `Yes: ${software.slice(0, 3).map(nameAndText).join(' ')}${all} The prompt is for when you want it exactly your way.`;
  }
  if (open.length > 0) {
    const one = open.length === 1;
    return `Yes, in part: ${listNames(open.map(nameAndLicense))} ${one ? 'has' : 'have'} open-source code; the ${one ? 'pick' : 'picks'} on this page ${one ? 'is its' : 'are their'} hosted free ${one ? 'plan' : 'plans'}.${all}`;
  }
  const publicCode = (app.priorArt ?? []).filter((p) => CODE_HOST.test(p.url));
  if (picks.length > 0) {
    // Its public code is known by the link itself, or by the project of that name in priorArt.
    const rejected = (app.rejectedAlternatives ?? []).filter((p) => filled(p.desc) && (CODE_HOST.test(p.url) || publicCode.some((x) => x.name === p.name))).slice(0, 2);
    const left = rejected.length ? `We looked at ${rejected.length === 1 ? 'this project' : 'these projects'} with public code and left ${rejected.length === 1 ? 'it' : 'them'} out: ${sentences(rejected)}` : '';
    const kinds = picks.map((p) => licenseKind(pickLicense(p)));
    if (kinds.some((k) => k == null)) return left || null;
    const one = picks.length === 1;
    const limited = picks.filter((p, i) => kinds[i] === 'limited');
    const closed = picks.filter((p, i) => kinds[i] === 'closed');
    const why = [
      limited.length > 0 && `The code of ${listNames(limited.map(nameAndLicense))} is public, under a licence that limits how it may be used.`,
      closed.length > 0 && (limited.length > 0 ? `Closed source: ${listNames(closed.map((p) => p.name))}.` : `The free ${one ? 'pick listed here is' : 'picks listed here are'} closed source: ${listNames(closed.map((p) => p.name))}.`),
      left || (publicCode.length > 0 && `${publicCode.length === 1 ? 'A project' : 'Projects'} with public code to build on: ${sentences(publicCode.slice(0, 2))}`),
    ];
    return `Not among the picks on this page. ${why.filter(Boolean).join(' ')}`;
  }
  return publicCode.length > 0
    ? `Yes: ${sentences(publicCode)} Using prior art is also vibecoding; the prompt is for when you want it exactly your way.`
    : 'No mature open-source alternative worth pointing at, which is exactly why the one-shot prompt on this page exists.';
}
