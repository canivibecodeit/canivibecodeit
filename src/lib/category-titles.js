/* Category page (3+ apps): it lists the paid apps in the category, ranked by
   how many people replaced them, with a verdict on each. Title and
   description say exactly that. Patterns only. `apps` in page order. */

// "a", "a and b", "a, b and c"
const listJoin = (xs) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

export function categoryListTitle(apps, phrase) {
  return `${apps.length} paid ${phrase} ranked: which ones AI can replace`;
}

export function categoryListDescription(apps, phrase) {
  const count = (v) => apps.filter((a) => a.verdict === v).length;
  const verdicts = [
    [count('yes'), 'YES'],
    [count('kinda'), 'KINDA'],
    [count('no'), 'NOT REALLY'],
  ]
    .filter(([n]) => n > 0)
    .map(([n, w]) => `${n} ${w}`)
    .join(', ');
  const names = apps.slice(0, 4).map((a) => a.name);
  const lead = apps.length > names.length ? `${names.join(', ')} and more` : listJoin(names);
  return `${apps.length} paid ${phrase} ranked by how many people replaced them, with a verdict on each: ${verdicts}. ${lead}.`;
}
