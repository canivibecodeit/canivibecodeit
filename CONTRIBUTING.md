# Contributing an app

Every app on the death list is one JSON file in `data/apps/<slug>.json`, added by PR.
The repo is the admin panel. Don't feel like writing JSON? The
[submit form](https://canivibecodeit.com/submit) drafts the entry and opens the
PR for you — this document is the spec either way, and PRs are always welcome
directly.

## Schema

```jsonc
{
  "slug": "granola",             // filename must match; lowercase, hyphens
  "name": "Granola",             // display name ("Senja / Testimonial.to" for a pair)
  // "searchName": "Moz",        // optional, only when the product is commonly known by a
                                 // shorter name than its display name ("Moz" for "Moz Pro");
                                 // used on the alternatives page; never the
                                 // name of one of the app's own alternatives
  "domain": "granola.ai",        // primary domain, used to fetch the favicon
  "category": "meeting-notes",   // one of the keys in src/lib/apps.js CATEGORIES
  "subcategory": "meeting transcription + AI notes",  // optional, freeform
  "tagline": "AI meeting notepad ...",                // one line, what the app is
  "priceMonthly": 14,            // typical paid tier, USD billed monthly; null if it varies
  "discontinued": null,          // optional: if the product is dead, a fragment that
                                 // reads as "{name} {discontinued}." e.g. "shut down on
                                 // September 24, 2025". The page keeps the verdict but
                                 // shows a post-mortem banner and past-tense pricing.
  // "salesEndedOn": "2026-05-31", // optional: closed to new customers but still running;
                                 // the price is labelled as for existing customers, and
                                 // the app stays off paid lists. Required when any text
                                 // here says sales to new customers have ended
  // "closesOn": "2027-03-01",   // optional: the vendor has announced the day it stops; no
                                 // saving is shown and the app stays off paid lists. Needs a
                                 // statusNote. Once closed, set "discontinued" instead
  // "productChangedOn": "2026-12-22", // optional: the day it was seen that the vendor now
                                 // sells a different product under this name. The entry
                                 // stays a review of the old one: its price reads as the
                                 // last one seen, no plan table, off paid lists. Needs a
                                 // statusNote that says what changed
  // "statusNote": {             // optional, for a product that is alive but changing:
  //   "text": "Windsurf was renamed Devin Desktop on June 2, 2026.",  // plain facts, at
                                 // most 200 characters, ends with a full stop
  //   "date": "2026-12-22",     // the day it was read on the vendor's page
  //   "url": "https://..."      // that page
  // },
  // "pageNote": {               // optional, what a reader has to know before using any of the
  //                             // free picks, e.g. a platform rule they break. Printed at the
  //   "text": "...",            // top of the alternatives page and above the picks on the app
  //   "date": "2026-12-23",     // page. Plain text in your own words, at most 300 characters,
  //   "url": "https://..."      // ends with a full stop; `url` is where it was read
  // },
  // "picksInOrder": true,       // optional: list the free picks in the order of this file
                                 // instead of by stars
  "pricing": {                   // provenance — prices drift, receipts matter
    "plan": "Business", "basis": "monthly per user",
    "unit": "per-seat",          // flat | per-seat | usage | one-time | custom
    "source": "https://www.granola.ai/pricing", "checkedOn": "2026-07-30",
    "confidence": "high", "notes": null, "native": "14 USD",
    "freeTier": "The free Basic plan includes AI notes but only limited meeting history.",
    // freeTier is optional: one plain sentence on the free tier (or that there
    // isn't one), verified against the live pricing page. Pages that have it
    // show a pricing section, so only add it with a fresh checkedOn.
    "tiers": [                   // optional researched block; all fields below
      {                          // travel together when tiers is present
        "name": "Business",
        "monthly": 14,           // USD/month billed monthly; null = not offered
        "annualPerMonth": null,  // USD/month billed annually; null = not offered
        "per": "user",           // "user" | "workspace" | "flat"
        "limits": "Unlimited meetings and history.",  // numeric caps, one line. A plan sold in sizes
                                 // says "From ..." and the largest price; a price in another
                                 // unit comes first ("$1 per credit; ...")
        "notes": null
        // Optional, when the row is no plan a new customer takes by itself:
        // "kind": "add-on"      // add-on | usage | term | volume | restricted | plan. Such a row
                                 // stays in the table and never sets "from $X".
                                 // restricted: only some buyers get it, or it is part of
                                 // the tool (students, a viewer seat, a side product), or
                                 // it is not on sale yet. "plan" is the opposite: a plan
                                 // for everybody whose name sounds restricted
        // "rate": "$10 per hour of audio"  // what a row without a subscription costs by use
        // "minSeats": 3         // the plan starts at 3 seats; required when "limits" says so
        // "promo": "first-year price" // the price is an offer; printed next to it
        // "condition": "can renew at a higher price" // anything else to know with the price; printed next to it
        // "yearlyTotal": { "price": 950, "upTo": 10 } // a yearly plan sold in steps of team size:
                                 // the first step's price and users; annualPerMonth is null
        // "seatSteps": [2, 3, 4, 5, 10] // seats sold in steps: the team sizes there are
        // "seats": { "included": 1, "extra": 20, "max": 5 } // a price for the whole account:
                                 // the people it covers (or "unlimited"), what one more costs
                                 // a month, and the most there can be
        // "yearlyPromo": true   // only annualPerMonth is an offer; sentences leave it out
        // "once": 59.99         // USD paid once (monthly and annualPerMonth null);
        //                       // null: a license that costs less than the others, price not confirmed
        // "unit": "channel"     // what the price is per, when "per" cannot say it; null = flat
        // "convertedFrom": "EUR" // this row's USD figure is converted
      }
    ],
    // "convertedFrom": "EUR",   // the vendor bills in this currency: pages say "about $25.66"
    // "chargedLocally": true,   // with convertedFrom: listed in it, charged in the buyer's own currency
                                 // and name it; converted at the ECB rate of checkedOn, named in "notes"
    // "once": 9.99,             // unit "one-time" without a priced row in tiers
    // "passDays": 30,           // what "once" buys is a pass for that many days
    // "product": "Superhuman Mail",  // when the table covers one part of a suite
    // "freePlanNote": "...",    // one sentence after "X has no free plan."
    // "priceNote": "...",       // one sentence at the end of the cost and the free answer
    "freeTierCaps": "Unlimited meetings, 30 days of history.", // numeric caps in one line, or "no free tier"
    "billingTerms": "monthly only, no annual plan",  // says plainly when there is NO annual plan
    "priceChanges": [],          // only sourced changes: { what, fromUsd, toUsd, when: "YYYY-MM", source }
    "hiddenCosts": null,         // overages, add-ons, seat minimums in one line, or null
    "tiersCheckedOn": "2026-08-11",     // the day every plan, price and limit of the table was read
    // "tiersPricesUpdatedOn": "2026-12-22", // some prices were read later: the day of the newest one;
                                 // each such row names them: "updatedPrices": ["monthly", "annualPerMonth"]
    "tiersSources": ["https://www.granola.ai/pricing"],
    "freeLimits": {              // optional: the free plan's limits as numbers, see below
      "checkedOn": "2026-12-22", "url": "https://www.granola.ai/pricing",
      "paidPlan": "Business",
      "limits": { "history": { "number": 30, "unit": "day" } }
    }
  },
  "verdict": "yes",              // "yes" | "kinda" | "no"
  "verdictConfidence": "medium", // how sure we are
  "verdictSummary": "One paragraph of honest reasoning shown on the page.",
  "coreLoopDIY": "What the one-shot build actually does, in one sentence.",
  "diyTimeEstimate": "one sitting",   // "one sitting" | "multi-day" | ...
  "requirements": ["OpenAI/Anthropic API key"],  // what the DIY build needs
  "whatYouLose": ["sync across devices"],        // 3–5 honest bullets
  "moatTags": ["execution-polish", "integrations"],  // 1–3, see the list below
  "moatNotes": "polish/sync/collaboration",      // optional freeform aside, null is fine
  "whyPeopleStillPay": "One honest paragraph.",
  "priorArt": [                  // DIY building blocks & inspiration for builders, [] if none
    { "name": "quill", "url": "https://github.com/...", "desc": "open-source alternative" }
  ],
  "alternatives": [              // curated FINISHED free/OSS products, [] if none — see the rules below
    {
      "name": "AppFlowy",
      "url": "https://appflowy.io",          // homepage the visitor lands on
      "type": "open-source",                 // "open-source" | "free"
      // "ownFreePlan": true,                // only on the app's OWN free plan ("Canva Free" on Canva)
      // "openCode": { "license": "MIT" },  // only on a free entry: the code behind the hosted plan is open; for a part of it
      //                                    // { "part": "the plugin", "license": "GPL-3.0", "closed": "the hosted plan" }. Never say it in "desc"
      "repo": "https://github.com/AppFlowy-IO/AppFlowy",  // required if open-source, null if "free"
      "platforms": ["macos", "self-hosted"], // 1+ of: web, macos, windows, linux, ios, android, self-hosted, cli, browser-extension
      "desc": "Notion, except your data lives on your disk.",  // one dry line, site voice
      "stars": 64100,                        // GitHub stars at check time; null for "free"
      "lastCommit": "2026-07",               // "YYYY-MM"; null for "free"
      "selfHost": "one-click",               // what running it costs: "hosted" | "one-click" | "docker" | "ops"
      "checkedOn": "2026-08-05",             // when you verified it's real, free, and alive
      "facts": {                             // optional verified fact block, see rules below
        "license": "AGPL-3.0",               // SPDX id, "proprietary-free", or null
        "runs": "both",                      // "local" | "cloud" | "both" | "self-hosted"
        "hosted": "free",                    // optional, their own hosting: "free" | "trial" | "paid" | "none"
        "freePlan": "1 user, 100 MB, 7 days of history",  // optional, limits of that free plan, or null
        "install": "Desktop download; docker compose for the server",  // one line
        "engines": null,                     // AI tools: models/backends it uses, else null
        "dataFormat": "Markdown files on disk",  // where user data lives, or null
        "gapVsPaid": "One sentence: the single biggest thing it does WORSE than the paid app.",
        "setupBlocker": null,                // first real obstacle for a non-expert; null = installs clean
        "sources": ["https://github.com/AppFlowy-IO/AppFlowy/blob/main/LICENSE"],
        "checkedOn": "2026-08-11"
      }
    }
  ],
  "rejectedAlternatives": [        // the obvious recommendations that FAIL the bar, [] if none
    { "name": "Serposcope", "url": "https://serposcope.serphacker.com", "desc": "Once the obvious free answer; archived in 2024." }
  ],
  "relatedSlugs": ["otter-ai"],  // curated related apps (optional)
  // "competitorSlugs": ["fireflies-ai", "fathom-ai"],  // optional: slugs of direct
                                 // competitors in the directory, at most 10;
                                 // [] = none, so the page lists no paid tools
  "pagePriority": 5,             // 1–5 editorial weight for default ordering
  "verifiedOneShot": false,      // true only with a linked proof repo
  "notes": "One-line editorial for the entry.",
  "prompt": "Build me a ...",    // the one-shot prompt — see prompt rules below
  "promptCurated": true          // false = generated from coreLoopDIY, PRs welcome
}
```

Thin entries are welcome, but every key has to be there — use `null` for the prose
you don't have and `[]` for the lists (`subcategory`, `coreLoopDIY`,
`diyTimeEstimate`, `moatNotes`, `whyPeopleStillPay`, `notes` and `priceMonthly` all
take `null`). `npm run validate` checks the whole dataset and tells you exactly
what's off; CI runs the same check on your PR. Improving a `promptCurated: false`
prompt into a real hand-written one (and flipping the flag) is one of the most
valuable PRs you can send.

`priceMonthly` is the price for **one** seat when `pricing.unit` is `per-seat` — the
site multiplies it by the team size you type in. Pick the unit that matches how the
vendor actually charges: `flat` (one price per month), `per-seat` (per user),
`usage` (metered credits/events), `one-time` (a single purchase), `custom` ("contact
sales"). "Sort: spend" uses the monthly price a row shows; a "from $13/mo" price counts as 13.

If the vendor sells the plan by the month, `priceMonthly` is that monthly price, and the
lower yearly-billed rate goes in the plan table (`annualPerMonth`). Only when there is no
monthly price, divide the yearly price by twelve and say "billed yearly" in
`pricing.basis`. A cheap first month or a sale price is not a monthly price.

`pricing.plan` names the plan the price belongs to. If that plan is in the table, one of its rows must carry
`priceMonthly`. Pick the cheapest plan that does what the page reviews.

Plan limits, billing terms and extra costs are printed on the app's page. State the fact
a reader needs, such as "10 projects" or "the limit is not published", and leave out how
the price page was read.

Also add the app's favicon as `public/icons/<slug>.png` (64px; a favicon service export
is fine).

### `pricing.freeLimits`

What the free plan allows, as numbers. The guides for scheduling, forms and
meeting notes compare these in one table; other categories don't show them yet.
Read the vendor's page yourself on `checkedOn`, and read the price of `paidPlan`
(the cheapest plan one customer can buy, by its name in `tiers`: no minimum number
of seats, no add-on) the same day. After 120 days the product drops out of the table
until somebody reads the page again.

- Keys: `users`, `links` (booking pages, links or event types), `bookings`,
  `calendars`, `forms`, `responses`, `badge`, `recordings`, `length` (longest
  meeting), `history` (how long things are kept), `ai`.
- A limit is `{ "number": 300, "unit": "minute", "period": "month", "per": "user" }`:
  the unit in the singular, `period` (`day`, `week`, `month`, `quarter`, `year`,
  `total`, `unknown`) and `per` only when the page gives them. `unknown` = the page
  gives a number but not whether it renews.
- Next to a number: `or` = the other number the vendor's own pages give
  (`{ "number": 75, "period": "quarter" }`), `most` = a second cap inside the first
  (`{ "number": 5, "period": "day" }`), `note` = a few words the number needs
  ("unlimited in its apps").
- `number` can also be `"unlimited"`, `"limited"` (the page says so without a
  number) or `"unclear"` (the vendor's own pages disagree and one of them gives no
  number), then without a unit. Only `"unlimited"` may name what is unlimited:
  `{ "number": "unlimited", "unit": "AI summary", "note": "AI chat included" }`.
- `"badge": "stays"` = removing the vendor's badge needs a paid plan.
- Leave a key out when the vendor says nothing: the table prints "not stated". So
  read the whole price page first, closed questions and tabs included, and the help
  page on plans. `more` is that second page when a limit comes from it, or a list of
  two pages.
- No free plan: `"limits": null`, with `only` when one thing stays free without a
  plan (`{ "free": "meeting polls", "paid": "booking links" }`). A free plan whose
  limits the page did not show you: `"limits": "unread"`.
- The guide prints the monthly price of `paidPlan` everywhere on the page. With
  `pricing.convertedFrom`, or when the tier's `notes` say "Converted from", it is
  rounded and says "about".
- `freeTierCaps` and the free plan's `limits` line must say the same numbers;
  `npm run validate` checks that.

## Verdict criteria

- 🟢 **yes** — a competent AI coding agent produces a usable personal version in one
  session, self-hosted or local, no hard third-party dependency (or only trivial API
  keys). The core value survives without the SaaS's network/data moat.
- 🟡 **kinda** — buildable in a weekend but with real gaps (mobile app, sync,
  integrations, OAuth pain). Say what the gaps are.
- 🔴 **not really** — the value IS the network, the data, the infra, or compliance.
  These entries make the site credible: explain *why* it survives, and give the prompt
  for the closest honest consolation build (or say "don't").

## Moat tags

`moatTags` answers one question: structurally, why do people still pay for this
instead of building a replacement? Pick 1–3, strongest first, from this list — don't
invent new ones. `moatNotes` is free text for anything the tags miss.

- `network-effects` — it's better because other people are on it: social graphs,
  communities, respondent pools, audience reach.
- `marketplace-liquidity` — two sides that need each other: buyers and sellers,
  merchants and customers.
- `proprietary-data` — data you can't rebuild: indexes, crawls, live feeds, archives,
  maps, unique datasets.
- `proprietary-models` — custom-trained or frontier models plus the compute and
  inference behind them.
- `switching-costs` — your own accumulated history, config and habits make leaving
  painful, whatever the features are like.
- `integrations` — connector breadth and the endless upkeep: OAuth, calendars, banks,
  plugin ecosystems, platform partnerships.
- `compliance-regulatory` — regulated ground: payments licensing, payroll, tax, KYC,
  HIPAA/SOC2, legal exposure.
- `brand-trust` — people pay because it's *this* vendor: security assurance,
  credibility with counterparties, nobody-got-fired.
- `scale-infra` — infrastructure one person can't match: global hosting, uptime
  guarantees, media pipelines, email deliverability, monitoring fleets.
- `hardware` — physical devices, or data only the vendor's hardware produces.
- `collaboration` — it only pays off when the whole team is on it: shared editing,
  presence, permissions, team workflow.
- `content-rights` — licensed content, music and media rights, curriculum, template
  and asset libraries.
- `execution-polish` — polish, reliability, sync quality, workflow depth, import
  fidelity. This is execution, not structure — it's the moat AI erodes. An entry
  tagged *only* `execution-polish` is saying there's nothing structural left, so be
  honest either way.

## Alternatives rules

`alternatives` is the escape hatch: finished free/open-source products a
**non-builder** could adopt today instead of paying. It is NOT the same as
`priorArt` (building blocks and inspiration for people who will build). Max 8,
best first. Every entry must clear all four bars:

1. **A finished product** — installable app or usable hosted service. Not a
   library, framework, or API. A polished self-hosted app (one container, real
   docs, real website) counts; a bare build-from-source repo does not.
2. **Actually free, indefinitely** — a real OSS license, or a free tier that
   genuinely covers replacing the paid app long-term. No trials. Where a free
   plan has limits, the entry names the known ones (`desc`, `gapVsPaid` or
   `freePlan`).
3. **Real and maintained** — not archived, active within ~12 months, real
   adoption (rough bar: 500+ stars or active releases plus a real docs site).
4. **An alternative to this app's core job**, not an adjacent tool.

Whether a pick is called open source is decided by `type` and `facts.license`
together, the licence read at the source. A public repository under a licence that
limits use is `free`, and so is the free plan of a hosted service, whatever its
code is under. Give the same product the same licence on every page.

`type: "free"` means closed-source freeware, a genuinely sufficient free tier, or
public code whose license limits use (name it in `facts.license`) — `repo`,
`stars` and `lastCommit` are `null` for those. `stars` may also be `null` when the
code is on a host without stars. `selfHost` is honest about
what "free" costs to run: `hosted` (they run it), `one-click` (installer or
desktop app), `docker` (a container and a compose file), `ops` (a real stack —
databases, proxies, upkeep). Write `desc` in site voice (dry, honest), never the
vendor's marketing line.

An app's own free plan ("Canva Free" on Canva) is not an alternative to it. If it
is on the list, mark it `ownFreePlan: true`: the pages then state it as a fact
about the app, with the limits from `pricing.freeTierCaps`, and leave it out of
the alternatives. The page of the free plan (`/alternative/canva-free`) does not
count the app among those it replaces. If fewer than two others are left, there is
no such page and its address leads to the app (`OWN_PLAN_REDIRECTS`). A
self-hosted or open-source edition of the same product is a real alternative and
gets no mark.

The same product can be an alternative to many apps. The site shows one pair of
`stars` and `lastCommit` per repository: the pair of the entry with the newest
`checkedOn` (same day: the later commit month). So read both again whenever you
renew an entry's `checkedOn`; you don't have to touch the other files.

Pages order the picks by stars, or as listed when the app has
`"picksInOrder": true` (stars say little about these picks). `"partialFit": true` on an entry puts it after
the others, whatever its stars: use it when the product does only a part of what
the page's app is for and the entry's own text says so (a workspace that also
draws mind maps, on a mind map app). Leave it off otherwise. It adds no label.

A pick whose vendor has announced its last day carries `"closesOn": "2027-06-30"`
and `"closesSource"` (the vendor's page that says so, https). Put it at the end of
the list: the pages show it last with the date and the source, and leave it out
once that day is over. It cannot be a pick in a category guide. If the product
has a page of its own (`/alternative/<name>`), say in `CLOSING_REDIRECTS`
(`src/lib/path-redirects.js`) where that address leads afterwards.

Use the name the vendor uses today. When a pick is renamed, add the old name to
`src/lib/renamed-picks.js`: the validator then refuses it in every list, and the
page prints "formerly ..." next to the new one. If the address of the product's
page (`/alternative/<name>`) would change, keep it with `slug` there or add a
redirect in `src/lib/path-redirects.js`.

`facts` is optional per entry: verifiable facts checked against live primary
sources (license file, repo, docs, pricing page), each block carrying its own
`sources` and `checkedOn`. Inside it `null` is a finding, not a blank:
`setupBlocker: null` means "verified to install clean", `engines: null` means
"not an AI tool". Never guess a fact: leave the whole block off rather than
padding it. The one exception is a block that only has `license`, `sources` and
`checkedOn`: it records the license and says nothing about the rest. If you read
only the license of a full block again, keep `checkedOn` and add
`licenseCheckedOn`; the page prints both days. `hosted` and
`freePlan` say what the vendor's own hosting costs;
`"ownFreePlan": true` marks an entry that is the free plan of a paid product: its
page then says "Free plan" instead of "Genuinely free". A
category page shows an entry that runs in the vendor's cloud only with `hosted`
filled in.

`rejectedAlternatives` captures the tools everyone recommends that FAIL the bar
(archived, trial-only, a template rather than a product) with the reason in
`desc` — the site shows these so readers stop wasting evenings on them. `url`
may be `null`. Max 8, and the reason must be verifiable, not a vibe. One heads-up: adding your own
product to `alternatives` lists across the directory will get the PR closed —
suggest it for the one app it genuinely replaces and let the bar decide.

## Prompt rules

The prompt is the product. It must be:

- **Genuinely runnable** — someone pastes it into Claude Code / Codex / Cursor in an
  empty folder and gets a working thing. No hand-waving.
- **Opinionated about stack** — pick one; don't offer menus.
- **Explicit about scope** — say what's included AND what's deliberately out.
- **15–30 lines.** If it needs more, the verdict probably isn't "yes".
- **Honest** — no accounts/cloud/telemetry unless the app genuinely needs it; secrets
  go in `.env`; include README/permissions notes where relevant.

## Comparison pages

`/compare/<a>-vs-<b>` puts two apps side by side. Each pair is one file,
`data/compare/<a>-vs-<b>.json`, with the two slugs in alphabetical order; the other
order redirects. The page takes plans, verdicts and free picks from `data/apps`, and
this from the pair file:

- `about` — the opening: what each app is for and the difference that decides, in two or
  three sentences. The first thing a visitor reads, so no detail of a free plan first.
- `description` — the page's description for search results, 165 characters at most.
- `team` — the plans a team of five is priced on, the ones the reasons speak about:
  `[{ "a": "Starter", "b": "Standard" }]`, at most two, each with an optional `use`
  ("who need a timeline"), `note` ("These are list prices."), `aside` and `plus` (a few
  words for one side: `{ "b": "which includes LinkedIn" }` after the plan's name,
  `{ "b": "use above its limits" }` after its price) and `"dollars": true` (a vendor's own
  currency also in dollars). The page works the sums out from the plan tables. A price for
  the whole account needs `seats` on its row of the app's plan table. In a text, write a
  conversion as "€139 (about $149)", at the rate of the plan table.
- `example` (optional) — one sentence with a case from daily use: `text`, the `questions`
  its facts come from, and `sums` for a figure that is worked out
  (`{ "text": "$134.90", "side": "a", "plan": "Starter", "people": 10 }`).
- `priceScope` (optional) — an answer (`value`, `url`, `checkedOn`) that says which product
  the prices are for, when a vendor sells two under nearly the same name. Printed after them.
- `rebuild` — one or two sentences on what an AI agent can rebuild and what is hard to
  copy, in line with the verdicts of both apps.
- `questions` — what decides between the two, in this order: what the app is for, people
  and price, limits, details; a row with an open answer comes last. `a` and `b` each hold `value` (a short
  answer in our own words), `url` (the page it was read on) and `checkedOn`. An answer
  you could not confirm is `null`: the page then prints "We could not confirm this". When you read
  the page and it does not say, use `{ "notStated": true, "url", "checkedOn" }`; a page
  that lists no such thing is no "no". Neither is counted. Set `"difference": false` when
  both answers mean the same to the question as asked: yes on both sides (also when the
  plan or the detail differs), the same number, or the same step of the price list (the
  second paid plan on both). "Partly" on both sides for different things is a difference,
  and so is the same export on another plan. Do not reword a question or add a row to reach 6.
- `chooseA` / `chooseB` — conditions that follow "Pick X if", each naming the
  `questions` it rests on (counted from 1), the one that concerns most buyers first.
  Each question must be confirmed for both apps, with different answers. Never a winner.
  When another row or a limit of the page narrows a condition, the condition says so:
  "you are at most 2 people and need a calendar without paying".
- `limits` and `moving` — answers of the same shape. A limit that repeats a row of the
  table stays out. With both ways of `moving` open, the page has no such section.
- `reviewedOn` and `reviewedTables` — the day somebody compared the whole text with both
  current plan tables, and the fingerprints of those tables (plan names, prices, units, price conditions).
  Read the pair first, then run `node scripts/compare-review.mjs sign <a>-vs-<b>`, which
  writes both. Without them there is no page.
- `liveSince` — the day the page went online. After a deploy, run
  `node scripts/compare-review.mjs live` and commit it.
- `removedOn` (optional) — the day a live page was taken off; its address then leads to
  `/compare`. Set it on every live page that goes off, also when that has another reason
  (an app closes, an answer is withdrawn and fewer than 6 differences are left): without
  it the address answers 404.
- `alsoAt` (optional, on an answer) — the second page, when it took two; a list of two
  addresses, when it took three.
- `picksFrom` (optional) — `["a"]` when only the free picks of that app fit the page.
- `names` (optional) — the short name, where the app's own is longer.
- `outsideTable` (optional, on an answer) — prices or plan names in it that are no plan
  prices, such as a fee: `["$0.50"]`.

No quotes and no notes: the validator refuses unknown keys. On a reviewed pair it also
refuses a price or plan name that is not in the app's current plan table, and warns when
a table was checked more than 90 days ago. From 120 days on, the page says so above the
prices. A vendor that sells in another currency (`convertedFrom` in the app file) needs
`"vendorPrice": { "monthly", "annualPerMonth" }` on each priced row; the page prints
those, and no condition names a price.

A page exists only when `reviewedOn` is set, both apps are sold, at least 6 questions are
confirmed for both with different answers, both plan tables were checked since
1 December 2026, and they are the ones in `reviewedTables` (`src/lib/compare.js`). When a
plan table changes later, a page with `liveSince` stays up and says when it was compared
and whose plans changed; `npm run validate` warns, and `node scripts/compare-review.mjs`
lists the pairs that need a new look.

## House rules

- Verdicts are editorial and honest — sponsorships never buy verdicts, and vote counts
  are never faked.
- Prices drift: check the app's pricing page when you touch an entry.
- No em dashes in UI copy; use `·`.
- One app per PR keeps review fast.
