/* Shape rules for data/compare/<a>-vs-<b>.json (CONTRIBUTING.md, "Comparison
   pages"). Unknown keys are refused, so research notes and vendor quotes never
   end up in a public file. */
import { changedTables, daysSince, isAnswer, isLive, teamCost, teamMoney, WARN_TABLE_DAYS } from './compare.js';
import { wholeUsd } from './plan-facts.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim() === v && v.length > 0;
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// How the check went is not an answer: such an answer is null.
const CHECKER_WORDS = /could not be read|not readable|pages? read\b|read today|re-check|\bour data|unconfirmed|not confirmed|bot check|importer (?:was )?found/i;

// A page that does not mention something has not said "no".
const NOT_LISTED = /\b(?:no|not) [\w -]{0,30}\b(?:listed|stated|shown|printed|given|named)\b/i;

const TOP = ['a', 'b', 'names', 'reviewedOn', 'reviewedTables', 'liveSince', 'removedOn', 'about', 'description', 'team', 'example', 'priceScope', 'questions', 'chooseA', 'chooseB', 'limits', 'moving', 'rebuild', 'picksFrom'];

// The sentences written per pair, with the length each may have.
const WRITTEN = { about: [80, 340], description: [80, 165], rebuild: [60, 260] };
// The page compares; it names no winner and speaks of no search result.
const JUDGES = /\b(?:best|better|worse|winner|wins|superior|leading)\b|\u2014/i;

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
      only(x, ['value', 'url', 'alsoAt', 'checkedOn', 'outsideTable'], where);
      text(x.value, `${where}.value`);
      if (NOT_LISTED.test(x.value ?? '')) bad(`${where}: "not listed" is no confirmed "no"; use notStated`);
    }
    if (x.outsideTable !== undefined && !(Array.isArray(x.outsideTable) && x.outsideTable.length && x.outsideTable.every((v) => isStr(v) && x.value.includes(v)))) {
      bad(`${where}.outsideTable must list words of the answer ("$0.50", "Parked")`);
    }
    const isPage = (v) => typeof v === 'string' && /^https:\/\/\S+$/.test(v);
    if (!isPage(x.url)) bad(`${where}.url must be an https address`);
    if (x.alsoAt !== undefined) {
      const more = [x.alsoAt].flat();
      if (!more.every(isPage) || (Array.isArray(x.alsoAt) && more.length !== 2)) bad(`${where}.alsoAt must be an https address, or a list of two`);
      if (new Set([x.url, ...more]).size !== more.length + 1) bad(`${where}.alsoAt is another page, not the same one`);
    }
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

  for (const [k, [min, max]] of Object.entries(WRITTEN)) {
    if (pair[k] === undefined) {
      if (pair.reviewedOn) bad(`${k} is missing: a reviewed pair needs it`);
      continue;
    }
    text(pair[k], k);
    if (!isStr(pair[k])) continue;
    if (!pair[k].endsWith('.')) bad(`${k} must end with a full stop`);
    if (pair[k].length < min || pair[k].length > max) bad(`${k} must have ${min} to ${max} characters, it has ${pair[k].length}`);
    if (JUDGES.test(pair[k])) bad(`${k} uses "${JUDGES.exec(pair[k])[0]}": describe, name no winner, no long dash`);
  }
  if (pair.picksFrom !== undefined && !(Array.isArray(pair.picksFrom) && pair.picksFrom.length < 2 && pair.picksFrom.every((s) => ['a', 'b'].includes(s)))) bad('picksFrom names the one side whose free picks fit the page, or none');
  if (pair.team === undefined) {
    if (pair.reviewedOn) bad('team is missing: the plans a team of five is priced on');
  } else if (!Array.isArray(pair.team) || !pair.team.length || pair.team.length > 2) bad('team must hold one or two entries');
  else pair.team.forEach((t, i) => {
    if (!isObj(t)) return bad(`team[${i}] must be an object`);
    only(t, ['a', 'b', 'use', 'note', 'aside', 'plus', 'dollars'], `team[${i}]`);
    if (t.dollars !== undefined && t.dollars !== true) bad(`team[${i}].dollars is true or left out`);
    for (const k of ['aside', 'plus']) {
      if (t[k] === undefined) continue;
      if (!isObj(t[k]) || Object.keys(t[k]).some((s) => !['a', 'b'].includes(s)) || !Object.values(t[k]).every((v) => isStr(v) && v.length <= 60 && !/[$€£\d.,;]/.test(v) && !JUDGES.test(v))) bad(`team[${i}].${k} holds a few words for a or b, without a figure`);
    }
    if (t.note !== undefined && !(isStr(t.note) && t.note.endsWith('.') && t.note.length <= 100 && !/\d/.test(t.note) && !JUDGES.test(t.note))) bad(`team[${i}].note is one short sentence without a figure ("These are list prices.")`);
    for (const s of ['a', 'b']) if (!isStr(t[s])) bad(`team[${i}].${s} must be the name of a plan`);
    if (t.use !== undefined && !(isStr(t.use) && t.use.startsWith('who ') && !/[.,;]$/.test(t.use))) bad(`team[${i}].use follows "For five people": "who need a timeline"`);
  });
  if (pair.example !== undefined) {
    const x = pair.example;
    if (!isObj(x)) bad('example must be an object');
    else {
      only(x, ['text', 'questions', 'sums'], 'example');
      text(x.text, 'example.text');
      if (isStr(x.text) && (!x.text.endsWith('.') || x.text.length > 260 || JUDGES.test(x.text))) bad('example.text must be at most 260 characters, end with a full stop and name no winner');
      if (!Array.isArray(x.questions) || !x.questions.length || x.questions.some((n) => !pair.questions?.[n - 1])) bad('example.questions must name the rows its facts come from');
      if (x.sums !== undefined && !(Array.isArray(x.sums) && x.sums.every((s) => isObj(s) && Object.keys(s).join() === 'text,side,plan,people' && isStr(s.text) && x.text?.includes(s.text) && ['a', 'b'].includes(s.side) && isStr(s.plan) && Number.isInteger(s.people)))) {
        bad('example.sums must hold { "text": "$134.90", "side", "plan", "people" }, each text a price of the example');
      }
    }
  }
  if (pair.priceScope !== undefined) {
    const x = pair.priceScope;
    answer(x, 'priceScope');
    if (!isStr(x?.value) || !x.value.endsWith('.') || x.value.length > 200 || JUDGES.test(x.value)) bad('priceScope.value must be at most 200 characters, end with a full stop and name no winner');
  }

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
      if (JUDGES.test(c.condition ?? '')) bad(`${where}.condition names a winner or has a long dash`);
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

// Our conversion behind a vendor's own price: "€139 (about $149)".
const CONVERTED = /[€£](\d[\d,]*(?:\.\d+)?) \(about \$(\d[\d,]*(?:\.\d+)?)\)/g;
// A price that has no dollar amount to compare it with.
const unlike = (text) => {
  const left = text.replace(CONVERTED, '');
  return /[€£]\d/.test(left) || (left === text && /\$\d/.test(left));
};
const toNumber = (s) => Number(s.replace(/,/g, ''));
const near = (x, y) => Math.abs(x - y) < 0.011;
// A price of the table: monthly, yearly per month, the year as a whole (which
// was divided by 12 and rounded, so to the nearest few cents; or the first step
// of a plan sold in steps), or paid once.
function inTable(n, tiers, field) {
  return tiers.some((t) => {
    const at = field === 'usd' ? t : (t.vendorPrice ?? {});
    if (at.monthly != null && near(at.monthly, n)) return true;
    if (at.annualPerMonth != null && (near(at.annualPerMonth, n) || Math.abs(at.annualPerMonth * 12 - n) <= 0.07)) return true;
    if (field === 'usd' && t.yearlyTotal && near(t.yearlyTotal.price, n)) return true;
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
    for (const key of ['chooseA', 'chooseB']) pair[key].forEach((c, i) => unlike(c.condition) && problems.push(`${key}[${i}] names a price, but the two apps sell in different currencies`));
  }
  const look = (said, sides, where, allowed = []) => {
    const tiers = sides.flatMap((s) => tables[s]);
    // A conversion is the one of the plan table, rounded as everywhere (usdText).
    const text = said.replace(CONVERTED, (all, own, usd) => {
      const right = tiers.some((t) => ['monthly', 'annualPerMonth'].some((k) => t.vendorPrice?.[k] === toNumber(own) && Math.abs(wholeUsd(t[k]) - toNumber(usd)) < 0.006));
      if (!right) problems.push(`${where} converts "${all}", which is not the rate of the plan table`);
      return all.replace(/ \(about .*$/, '');
    });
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
  for (const k of ['about', 'description', 'rebuild']) if (pair[k]) look(pair[k], ['a', 'b'], k);
  if (isAnswer(pair.priceScope)) look(pair.priceScope.value, ['a', 'b'], 'priceScope', pair.priceScope.outsideTable);
  // The line for five people has to come out, and a sum in the example has to be right.
  const app = { a: { pricing: pricing.a }, b: { pricing: pricing.b } };
  (pair.team ?? []).forEach((t, i) => {
    for (const s of ['a', 'b']) if (!teamCost(app[s], t[s])) problems.push(`team[${i}].${s}: the plan table of ${pair[s]} does not say what five people pay on "${t[s]}"`);
  });
  if (pair.example) {
    for (const x of pair.example.sums ?? []) {
      const cost = teamCost(app[x.side], x.plan, x.people);
      if (cost?.monthly == null || teamMoney(cost, cost.monthly) !== x.text) problems.push(`example: ${x.people} people on ${pair[x.side]} ${x.plan} pay ${cost?.monthly == null ? 'an unknown sum' : teamMoney(cost, cost.monthly)} a month, not ${x.text}`);
    }
    look(pair.example.text, ['a', 'b'], 'example', (pair.example.sums ?? []).map((x) => x.text));
  }
  return problems;
}

/* What `npm run validate` says about a reviewed pair without failing: plan
   tables that are getting old. `day` is the older of the two check dates. */
export function pairWarnings(pair, day, now = new Date()) {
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
