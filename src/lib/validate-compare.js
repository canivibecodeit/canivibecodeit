/* Shape rules for data/compare/<a>-vs-<b>.json (CONTRIBUTING.md, "Comparison
   pages"). Unknown keys are refused, so research notes and vendor quotes never
   end up in a public file. */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim() === v && v.length > 0;
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// How the check went is not an answer: such an answer is null.
const CHECKER_WORDS = /could not be read|not readable|pages? read\b|read today|re-check|\bour data|unconfirmed|not confirmed|bot check/i;

const TOP = ['a', 'b', 'names', 'pricedInEuros', 'questions', 'chooseA', 'chooseB', 'limits', 'moving'];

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
    only(x, ['value', 'url', 'checkedOn'], where);
    text(x.value, `${where}.value`);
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
  if (pair.pricedInEuros !== undefined && !(Array.isArray(pair.pricedInEuros) && pair.pricedInEuros.length && pair.pricedInEuros.every((s) => s === 'a' || s === 'b'))) {
    bad('pricedInEuros must list "a", "b" or both');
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
    if (q.difference === false && !(q.a && q.b)) bad(`${where}.difference belongs to a question answered for both apps`);
    if (q.a && q.b && q.a.value === q.b.value && q.difference !== false) bad(`${where} has two equal answers: set difference to false`);
  });

  for (const [key, side] of [['chooseA', 'a'], ['chooseB', 'b']]) {
    if (!Array.isArray(pair[key]) || !pair[key].length) {
      bad(`${key} must be a non-empty array`);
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
        else if (!q[side]) bad(`${where} rests on question ${n}, which is not confirmed for this app`);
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
    for (const k of ['aToB', 'bToA']) answer(pair.moving[k], `moving.${k}`);
  }
  return problems;
}
