/* Prints how each category hub stands against its rules (lib/category-hub.js),
   then what is due for a new check. Nothing here changes a page. Exit code 1:
   a hub fails a rule or a pick is overdue. The other warnings are printed and
   leave the code at 0.
   Run: node scripts/category-hubs.mjs [YYYY-MM-DD] */
import { allApps } from '../src/lib/apps.js';
import { entryConflicts, oldestCheck, vibeTools } from '../src/lib/vibe-tools.js';
import { allHubs, GATE, hubDifference, hubProblems, hubText, staleParts } from '../src/lib/category-hub.js';

const DAY = 86_400_000;
const NOTICE_DAYS = 30;
const now = process.argv[2] ? Date.parse(`${process.argv[2]}T12:00:00Z`) : Date.now();
if (Number.isNaN(now)) {
  console.error('usage: node scripts/category-hubs.mjs [YYYY-MM-DD]');
  process.exit(2);
}
const hubs = allHubs({ now });

for (const h of hubs) {
  const bad = hubProblems(h, hubs);
  const { own, similarity } = hubDifference(h, hubs);
  if (bad.length) process.exitCode = 1;
  console.log(
    [
      h.cat,
      h.title,
      `${h.sections.length} groups`,
      `${h.counts.picks} picks`,
      `${hubText(h).split(/\s+/).length} words`,
      `${own} own`,
      `${Math.round(similarity * 100)}% shared`,
      bad.length ? `FAILS: ${bad.join('; ')}` : 'passes',
    ].join(' | ')
  );
  for (const ref of h.missing) console.log(`    not shown: ${ref.join(' vs ')}`);
}

const firstDue = hubs
  .flatMap((h) => h.picks.map((p) => p.checkedOn))
  .sort()[0];
console.log(`\nChecks due (picks after ${GATE.factsMaxDays} days, prices, free plans and left-out reasons after ${GATE.priceMaxDays})`);
if (firstDue) console.log(`oldest pick check: ${firstDue}, due ${new Date(Date.parse(firstDue) + (GATE.factsMaxDays + 1) * DAY).toISOString().slice(0, 10)}`);
let warned = 0;
for (const h of hubs) {
  const today = staleParts(h, allApps(), now);
  const soon = staleParts(h, allApps(), now + NOTICE_DAYS * DAY);
  const line = (what, names, overdue = false) => {
    if (!names.length) return;
    warned++;
    if (overdue) process.exitCode = 1;
    console.log(`WARNING ${h.cat}: ${what}: ${names.join(', ')}`);
  };
  const added = (k) => soon[k].filter((n) => !today[k].includes(n));
  line('picks to check again', today.picks, true);
  line(`picks due within ${NOTICE_DAYS} days`, added('picks'));
  line('left-out reasons no longer shown', today.leftOut);
  line(`left-out reasons dropping out within ${NOTICE_DAYS} days`, added('leftOut'));
  line('free plans no longer shown', today.freePlans);
  line(`free plans dropping out within ${NOTICE_DAYS} days`, added('freePlans'));
  line('prices too old for the rebuild section', today.prices);
}
// The vibe coding tools page: prices go stale like the hubs' prices do.
const oldest = oldestCheck();
const toolsDue = Date.parse(oldest) + (GATE.priceMaxDays + 1) * DAY;
if (now + NOTICE_DAYS * DAY >= toolsDue) {
  warned++;
  console.log(`WARNING best-vibe-coding-tools: oldest check ${oldest}, due ${new Date(toolsDue).toISOString().slice(0, 10)}`);
}
for (const t of vibeTools()) {
  for (const c of entryConflicts(t)) {
    warned++;
    console.log(`WARNING best-vibe-coding-tools: ${t.name}: ${c}`);
  }
}
if (!warned) console.log('nothing due');
