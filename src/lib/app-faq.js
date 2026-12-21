/* FAQ answers built from an app's reader-facing fields.

   Rule: the `notes` field is an editor's aside ("Recheck price before
   merge") and is never read for anything a visitor or a crawler sees. */

const filled = (s) => typeof s === 'string' && s.trim().length > 0;
const endSentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/* First FAQ answer on a "NOT REALLY" page: why people still pay, else the
   moat note. Null when the app has neither: the page and the FAQPage data
   then leave the question out instead of printing a hollow sentence. */
export function noVerdictAnswer(app) {
  const lead = `Not really. ${app.name}'s value is not the code`;
  if (filled(app.whyPeopleStillPay)) {
    return `${lead}. ${endSentence(app.whyPeopleStillPay.trim())} See the honest breakdown above.`;
  }
  if (filled(app.moatNotes)) {
    const note = app.moatNotes.trim();
    // A full sentence stands on its own; a fragment follows a colon.
    return /^[A-Z]/.test(note) && /[.!?]$/.test(note)
      ? `${lead}. ${note} See the honest breakdown above.`
      : `${lead}: ${note.replace(/[.!?]+$/, '')}. See the honest breakdown above.`;
  }
  return null;
}
