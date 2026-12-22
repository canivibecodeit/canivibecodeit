/* Shape rules for data/compare/<a>-vs-<b>.json (CONTRIBUTING.md, "Comparison
   pages"). Unknown keys are refused, so research notes and vendor quotes never
   end up in a public file. */
import { changedTables, daysSince, isAnswer, isLive, WARN_TABLE_DAYS } from './compare.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim() === v && v.length > 0;
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// How the check went is not an answer: such an answer is null.
const CHECKER_WORDS = /could not be read|not readable|pages? read\b|read today|re-check|\bour data|unconfirmed|not confirmed|bot check|importer (?:was )?found/i;

// A page that does not mention something has not said "no".
const NOT_LISTED = /\b(?:no|not) [\w -]{0,30}\b(?:listed|stated|shown|printed|given|named)\b/i;

const TOP = ['a', 'b', 'names', 'reviewedOn', 'reviewedTables', 'liveSince', 'removedOn', 'questions', 'chooseA', 'chooseB', 'limits', 'moving'];

export function validatePair(pair, { file, slugs }) {
  const problems = [];
  const bad = (msg) => problems.push(msg);
  const only = (o, keys, where) => Object.keys(o).filter((k) => !keys.includes(k)).forEach((k) => bad(`${where} has an unknown key "${k}"`));
  const text = (v, where) => {
    if (!isStr(v)) bad(`${where} must be a non-empty string`);
    else if (CHECKER_WORDS.test(v)) bad(`${where} describes the check, not the product: use null for an answer that is not confirmed`);
  };
  const answer = (x, where) => {
    if (x === null) return;
    if (!isObj(x)) return bad(`${where} must be an object, or null when it is not confirmed`);
    if (x.notStated !== undefined) {
      only(x, ['notStated', 'url', 'checkedOn'], where);
      if (x.notStated !== true) bad(`${where}.notStated is true or left out`);
    } else {
      only(x, ['value', 'url', 'checkedOn', 'outsideTable'], where);
      text(x.value, `${where}.value`);
      if (NOT_LISTED.test(x.value ?? '')) bad(`${where}: "not listed" is no confirmed "no"; use notStated`);
    }
    if (x.outsideTable !== undefined && !(Array.isArray(x.outsideTable) && x.outsideTable.length && x.outsideTable.every((v) => isStr(v) && x.value.includes(v)))) {
      bad(`${where}.outsideTable must list words of the answer ("$0.50", "Parked")`);
    }
    if (typeof x.url !== 'string' || !/^https:\/\/\S+$/.test(x.url)) bad(`${where}.url must be an https address`);
    if (!isDay(x.checkedOn)) bad(`${where}.checkedOn must be "YYYY-MM-DD"`);
  };

  if (!isObj(pair)) return ['must be an object'];
  only(pair, TOP, 'the file');
  for (const s of ['a', 'b']) if (!slugs.has(pair[s])) bad(`${s} "${pair[s]}" is not an app in the directory`);
  if (!(pair.a < pair.b)) bad('a must come before b in the alphabet: one address per pair');
  if (file !== `${pair.a}-vs-${pair.b}.json`) bad('the filename must be <a>-vs-<b>.json');
  if (pair.names !== undefined) {
    if (!isObj(pair.names)) bad('names must be an object');
    else {
      only(pair.names, ['a', 'b'], 'names');
      Object.entries(pair.names).forEach(([k, v]) => text(v, `names.${k}`));
    }
  }
  for (const k of ['reviewedOn', 'liveSince', 'removedOn']) if (pair[k] !== undefined && !isDay(pair[k])) bad(`${k} must be "YYYY-MM-DD"`);
  const prints = pair.reviewedTables;
  if ((pair.reviewedOn === undefined) !== (prints === undefined)) bad('reviewedOn and reviewedTables go together: node scripts/compare-review.mjs sign <pair>');
  if (prints !== undefined && !(isObj(prints) && Object.keys(prints).join() === 'a,b' && Object.values(prints).every((v) => /^[0-9a-f]{12}$/.test(v)))) bad('reviewedTables holds the two fingerprints a and b, as the script writes them');

  if (!Array.isArray(pair.questions) || !pair.questions.length) return [...problems, 'questions must be a non-empty array'];
  pair.questions.forEach((q, i) => {
    const where = `questions[${i}]`;
    if (!isObj(q)) return bad(`${where} must be an object`);
    only(q, ['question', 'a', 'b', 'difference'], where);
    text(q.question, `${where}.question`);
    if (isStr(q.question) && !q.question.endsWith('?')) bad(`${where}.question must end with "?"`);
    answer(q.a, `${where}.a`);
    answer(q.b, `${where}.b`);
    if (q.difference !== undefined && q.difference !== false) bad(`${where}.difference is false or left out`);
    if (q.difference === false && !(isAnswer(q.a) && isAnswer(q.b))) bad(`${where}.difference belongs to a question answered for both apps`);
    if (isAnswer(q.a) && isAnswer(q.b) && q.a.value === q.b.value && q.difference !== false) bad(`${where} has two equal answers: set difference to false`);
    // "Yes, on Pro" and "Yes, from Premium" answer the question alike.
    const word = (x) => /^(yes|no)\b/i.exec(x?.value ?? '')?.[1].toLowerCase();
    if (pair.reviewedOn && word(q.a) && word(q.a) === word(q.b) && q.difference !== false) bad(`${where} is answered "${word(q.a)}" for both apps: set difference to false`);
  });

  for (const key of ['chooseA', 'chooseB']) {
    if (!Array.isArray(pair[key]) || (pair.reviewedOn && !pair[key].length)) {
      bad(`${key} must be an array, and not empty on a reviewed pair`);
      continue;
    }
    pair[key].forEach((c, i) => {
      const where = `${key}[${i}]`;
      if (!isObj(c)) return bad(`${where} must be an object`);
      only(c, ['condition', 'questions'], where);
      text(c.condition, `${where}.condition`);
      if (isStr(c.condition) && !/^(?:[a-z0-9]|[A-Z]{2})/.test(c.condition)) bad(`${where}.condition follows "if": start it in lower case`);
      if (isStr(c.condition) && /[.;]$/.test(c.condition)) bad(`${where}.condition takes no full stop`);
      if (!Array.isArray(c.questions) || !c.questions.length) return bad(`${where}.questions must name the questions it rests on`);
      for (const n of c.questions) {
        const q = pair.questions[n - 1];
        if (!Number.isInteger(n) || !q) bad(`${where}.questions: there is no question ${n}`);
        else if (!isAnswer(q.a) || !isAnswer(q.b)) bad(`${where} rests on question ${n}, which is not confirmed for both apps`);
        else if (q.difference === false) bad(`${where} rests on question ${n}, where both apps give the same answer`);
      }
    });
  }

  if (!isObj(pair.limits)) bad('limits must be an object');
  else {
    only(pair.limits, ['a', 'b'], 'limits');
    for (const s of ['a', 'b']) {
      if (!Array.isArray(pair.limits[s])) bad(`limits.${s} must be an array`);
      else pair.limits[s].forEach((x, i) => (x === null ? bad(`limits.${s}[${i}] must not be null`) : answer(x, `limits.${s}[${i}]`)));
    }
  }
  if (!isObj(pair.moving)) bad('moving must be an object');
  else {
    only(pair.moving, ['aToB', 'bToA'], 'moving');
    for (const k of ['aToB', 'bToA']) {
      if (pair.moving[k]?.notStated) bad(`moving.${k} is an answer, or null`);
      else answer(pair.moving[k], `moving.${k}`);
    }
  }
  return problems;
}

/* ---------- the text against the current plan tables ---------- */

// Names vendors give their plans. A word of this list in an answer has to be a
// plan in that app's table.
const PLAN_WORDS =
  'Advanced|Basic|Beginner|Builder|Business|Core|Creator|Early|Enterprise|Essentials|Established|Expand|Families|Flex|Grow|Growing|Growth|Guru|Hobby|Hobbyist|Individual|Launch|Lite|Max|Medium|Multichannel|Organization|Parked|Personal|Plus|Premium|Pro|Professional|Scale|Simple Start|Spark|Blaze|Standard|Start|Starter|Team|Teams|Ultimate';
const PLAN_NAME = new RegExp(`(?<![\\w-])(?:${PLAN_WORDS})(?![\\w-])(?! (?:Payments|Pay|Mail|Calendar|Cloud|Search|on:))`, 'g');
const NOT_A_PLAN = /^(?:Start|Team|Teams|Standard|Grow|Personal|Early|Medium|Core|Basic)$/;
const PRICE = /([$€£])(\d[\d,]*(?:\.\d+)?)/g;

const near = (x, y) => Math.abs(x - y) < 0.011;
// A price of the table: monthly, yearly per month, the year as a whole (which
// was divided by 12 and rounded, so to the nearest few cents), or paid once.
function inTable(n, tiers, field) {
  return tiers.some((t) => {
    const at = field === 'usd' ? t : (t.vendorPrice ?? {});
    if (at.monthly != null && near(at.monthly, n)) return true;
    if (at.annualPerMonth != null && (near(at.annualPerMonth, n) || Math.abs(at.annualPerMonth * 12 - n) <= 0.07)) return true;
    return field === 'usd' && t.once != null && near(t.once, n);
  });
}

/* Each plan and each plan price named in a pair's text has to be in the plan
   table of the app it is said about; fees and the like are declared on the
   answer as `outsideTable`. A condition is checked against both tables.
   `pricing` holds the two apps' pricing objects. */
export function checkAgainstTables(pair, pricing) {
  const problems = [];
  const tables = { a: pricing.a.tiers ?? [], b: pricing.b.tiers ?? [] };
  // The page prints a vendor's own currency, so each priced row needs it.
  for (const s of ['a', 'b']) {
    if (!pricing[s].convertedFrom) continue;
    for (const t of tables[s]) if ((t.monthly > 0 || t.annualPerMonth > 0) && !t.vendorPrice) problems.push(`${pair[s]}: the plan "${t.name}" needs vendorPrice, the vendor's own price`);
  }
  // Two currencies: a price in a condition would compare unlike numbers.
  if ((pricing.a.convertedFrom ?? 'USD') !== (pricing.b.convertedFrom ?? 'USD')) {
    for (const key of ['chooseA', 'chooseB']) pair[key].forEach((c, i) => c.condition.match(/[$€£]\d/) && problems.push(`${key}[${i}] names a price, but the two apps sell in different currencies`));
  }
  const look = (text, sides, where, allowed = []) => {
    const tiers = sides.flatMap((s) => tables[s]);
    const names = tiers.map((t) => t.name).join(' | ');
    for (const [all, sign, digits] of text.matchAll(PRICE)) {
      if (allowed.includes(all) || inTable(Number(digits.replace(/,/g, '')), tiers, sign === '$' ? 'usd' : 'own')) continue;
      problems.push(`${where} names ${all}, which is not in the current plan table`);
    }
    for (const m of text.matchAll(PLAN_NAME)) {
      const word = m[0];
      // "Team adds ..." at the start of a sentence is a plan; "Start with ..." is not.
      if (m.index === 0 && NOT_A_PLAN.test(word) && !/^(?:[,:;.]| (?:and|or|has|adds|includes|takes|plan)\b|$)/.test(text.slice(word.length))) continue;
      if (allowed.includes(word) || new RegExp(`(?<![\\w-])${word}(?![\\w-])`).test(names)) continue;
      problems.push(`${where} names the plan "${word}", which is not in the current plan table`);
    }
  };
  pair.questions.forEach((q, i) => {
    for (const s of ['a', 'b']) if (isAnswer(q[s])) look(q[s].value, [s], `questions[${i}].${s}`, q[s].outsideTable);
  });
  for (const key of ['chooseA', 'chooseB']) pair[key].forEach((c, i) => look(c.condition, ['a', 'b'], `${key}[${i}]`));
  for (const s of ['a', 'b']) pair.limits[s].forEach((x, i) => look(x.value, [s], `limits.${s}[${i}]`, x.outsideTable));
  for (const k of ['aToB', 'bToA']) if (isAnswer(pair.moving[k])) look(pair.moving[k].value, ['a', 'b'], `moving.${k}`, pair.moving[k].outsideTable);
  return problems;
}

/* What `npm run validate` says about a reviewed pair without failing: plan
   tables that are getting old. `day` is the older of the two check dates. */
export function pairWarnings(pair, day, now = new Date()) {
  if (!pair.reviewedOn || pair.removedOn) return [];
  if (!day) return ['has no check date on a plan table, so the page is off'];
  const age = daysSince(day, now);
  return age > WARN_TABLE_DAYS ? [`its older plan table was checked ${age} days ago (${day})`] : [];
}

/* A reviewed pair against the two apps as they are now. Problems fail the
   check. When a plan table is another one than at the review, the pair needs a
   new look: that is a warning, with what no longer fits the text, so that a
   price update never waits for a comparison page. `app` finds an app by slug. */
export function reviewState(pair, app, now = new Date()) {
  if (!pair.reviewedOn || pair.removedOn) return { problems: [], warnings: [] };
  const pricing = { a: app(pair.a)?.pricing ?? {}, b: app(pair.b)?.pricing ?? {} };
  const day = [pricing.a, pricing.b].map((p) => p.tiersCheckedOn ?? '').sort()[0];
  const live = isLive(pair, { app });
  const changed = changedTables(pair, app);
  const mismatches = checkAgainstTables(pair, pricing);
  if (changed.length) {
    const what = `needs a new look: the plan table of ${changed.join(' and ')} is not the one reviewed on ${pair.reviewedOn}`;
    return { problems: [], warnings: [`${what} (${live ? 'the page stays up and says so' : 'the page is off'})`, ...mismatches], changed, live };
  }
  const warnings = pairWarnings(pair, day, now);
  if (!live) warnings.push('is reviewed, but the page is off (an app is no longer sold, or a plan table is too old)');
  else if (!pair.liveSince) warnings.push('has no liveSince: once it is online, run node scripts/compare-review.mjs live');
  return { problems: mismatches, warnings, changed, live };
}
