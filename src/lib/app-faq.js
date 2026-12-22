/* FAQ answers built from an app's reader-facing fields.

   Rule: the `notes` field is an editor's aside ("Recheck price before
   merge") and is never read for anything a visitor or a crawler sees. */
import { isGone, isRepurposed } from './apps.js';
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
   without the page around it. */
export function verdictSentence(app) {
  const past = isGone(app) || isRepurposed(app);
  const moats = moatWords(app);
  if (app.verdict === 'yes') {
    return `Yes. An AI coding agent (Claude Code, Codex, Cursor) can build a usable personal replacement for ${app.name} in one session with the prompt on this page.`;
  }
  if (app.verdict === 'kinda') {
    return `Partly. An AI coding agent can rebuild the core of ${app.name} in a weekend with the prompt on this page, but not everything around it${moats && `: the original also ${past ? 'relied' : 'relies'} on ${moats}`}.`;
  }
  return `No. AI cannot fully replace ${app.name} today${moats && `, because its value ${past ? 'lay' : 'lies'} in ${moats}, not in its code`}.`;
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
