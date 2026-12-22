/* FAQ answers built from an app's reader-facing fields.

   Rule: the `notes` field is an editor's aside ("Recheck price before
   merge") and is never read for anything a visitor or a crawler sees. */
import { formatLicense, isGone, isRepurposed } from './apps.js';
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

/* "Is there an open-source alternative to X?" from the free picks the page
   shows, then the projects listed as prior art. "Yes" names open-source picks
   only. A pick typed "free" is never called open source, and it is called
   closed source only when its licence is on record as such. */
const isOpen = (pick) => pick.type === 'open-source';
const isClosed = (pick) => pick.facts?.license === 'proprietary-free';
const CODE_HOST = /^https?:\/\/(?:[\w-]+\.)*(?:github|gitlab|codeberg|sr|sourceforge)\.(?:com|org|ht|net)\b/;
const nameAndText = (p) => `${p.name} (${p.desc})`;

export function openSourceAnswer(app, { picks, hasAltPage }) {
  const open = picks.filter(isOpen);
  const yourWay = 'The prompt is for when you want it exactly your way.';
  if (open.length > 0) {
    const all = hasAltPage ? ` All ${picks.length} curated free alternatives are at canivibecodeit.com/${app.slug}/alternatives.` : '';
    return `Yes: ${open.slice(0, 3).map(nameAndText).join(' ')}${all} ${yourWay}`;
  }
  if (picks.length > 0) {
    const names = listNames(picks.map((p) => p.name));
    const one = picks.length === 1;
    const licensed = picks.filter((p) => p.facts?.license && !isClosed(p));
    if (licensed.length > 0) {
      return `None of the free picks on this page is listed as open source. Licences on record: ${licensed.map((p) => `${p.name} (${formatLicense(p.facts.license)})`).join(', ')}.`;
    }
    return picks.every(isClosed)
      ? `Not on this page. The free ${one ? 'pick listed here is' : 'picks listed here are'} closed source: ${names}.`
      : `Not on this page. The free ${one ? 'pick listed here is' : 'picks listed here are'} free to use, with no open-source licence on record: ${names}.`;
  }
  const projects = (app.priorArt ?? []).filter((p) => CODE_HOST.test(p.url));
  return projects.length > 0
    ? `Yes: ${projects.map(nameAndText).join(', ')}. Using prior art is also vibecoding; the prompt is for when you want it exactly your way.`
    : 'No mature open-source alternative worth pointing at, which is exactly why the one-shot prompt on this page exists.';
}
