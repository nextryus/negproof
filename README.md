# negproof

**Find out which negative keywords would block your customers, before you add them.**

negproof checks a list of negative keywords against your own Google Ads search terms report. It is for anyone who adds negatives to an account, by hand or through an AI agent.

[![CI](https://github.com/nextryus/negproof/actions/workflows/ci.yml/badge.svg)](https://github.com/nextryus/negproof/actions/workflows/ci.yml)

## Try it in 30 seconds

In the browser, with demo data already loaded: **[nextryus.github.io/negproof](https://nextryus.github.io/negproof/)**

In the terminal (Node 20.12 or newer, no account, no API key):

```sh
npx github:nextryus/negproof --demo
```

[![The web page checking ten negatives for a made-up plumber](docs/screenshot.png)](https://nextryus.github.io/negproof/)

The demo is a made-up plumbing company with ten reasonable negatives: `free`, `cheap`, `jobs`, `cost`, `reviews` and so on.

```text
These 10 negatives would have blocked 15 of your 84 conversions (18%).
Google does not list the searches behind 30% of the clicks and 20% of the conversions.
This check can't see them, so the real loss can be higher.

BLOCKS CONVERSIONS  these searches brought you conversions
  free
    6 conversions from $671 on 72 clicks. $112 per conversion, your average is $170.
    free estimate plumber denver (4), plumber free quote (2)

WASTE  zero conversions, with enough clicks to make bad luck unlikely
  jobs
    $362 on 69 clicks, 0 conversions. A phrase that converts like your average would
    show zero 2% of the time.
    plumber jobs denver, plumbing jobs near me, apprentice plumber jobs

UNPROVEN  zero conversions, but too few clicks to blame the phrase
  cheap
    $221 on 27 clicks, 0 conversions. A phrase that converts like your average would
    show zero 20% of the time. About 24 more clicks without a conversion would settle
    it.
    cheap plumber near me, cheap drain cleaning
```

(Shortened. The full output covers all ten.)

## Check your own list

1. In Google Ads: Insights and reports > Search terms. Pick 60 to 90 days, show Clicks, Cost and Conversions, remove any filter on the table, then Download > .csv.
2. Put your negatives in a text file, one per line. `free` is broad match, `"free quote"` is phrase, `[free quote]` is exact.
3. Run:

```sh
npx github:nextryus/negproof report.csv --check negatives.txt --brand "your brand"
```

Everything runs on your machine. The tool never connects to Google Ads and never changes your account.

| Option | What it does |
|---|---|
| `--brand acme,acmee` | Keeps brand searches out of the average. They convert far more often and make everything else look bad |
| `--confidence 99` | Asks for more evidence before calling a phrase waste. Default 95 |
| `--columns term=Suchbegriff,clicks=Klicks,...` | Column names for accounts that are not in English |
| `--json` | Full result, for scripts and agents |
| `--paste` | Only the negatives proven to be waste |

### As a guard for AI agents

The exit code is `1` when any negative blocks a conversion, `0` when none does and `2` when the input can't be read. An agent or a script can refuse to push the list:

```sh
negproof report.csv --check proposed.txt --json > verdict.json || echo "needs a human"
```

It also works as a library with no dependencies:

```js
import { check, parseNegatives, parseReport } from "negproof";

const { rows } = parseReport(csvText);
const { blocked, findings } = check(rows, parseNegatives('free\n"how to"'));
```

## How it decides

```mermaid
flowchart LR
  A[Search terms report] --> C{Does a query it matches<br>have conversions?}
  B[Your negatives] --> C
  C -- yes --> D[Blocks conversions]
  C -- no --> E{Would an average phrase<br>show zero this rarely?}
  E -- 5% of the time or less --> F[Waste]
  E -- more often --> G[Unproven:<br>clicks still needed]
```

A phrase with 0 conversions on 30 clicks looks like waste. If your account converts at 3%, an average phrase does that 40% of the time.

negproof asks: if this phrase converted like the rest of the report, how often would none of the conversions land on it? With `c` clicks out of `N`, and `K` conversions in total, that is `(1 - c/N)^K`. Small accounts have a small `K`, so they need more clicks before anything counts as waste.

## Known limits

- **Only what Google shows you.** The report leaves out searches with little activity, so a negative that looks clean here can still block a query you never saw. When the download has a `Total: Other search terms` line, negproof tells you how much is missing. Reports pulled through the API and downloads in other languages don't get that number.
- **Misspellings.** Google applies negatives to misspellings too. negproof matches words as written.
- **Recent clicks.** Conversions can arrive days later. End the date range a week or two ago if yours do.
- **Long lists.** At 95% confidence, a few average phrases will still look like waste by chance. Use `--confidence 99` for a long list.
- **Meaning is your call.** `plumber salary` can be unproven and still obviously wrong for you. Add it.
- **Tested on:** real downloads from an English Google Ads account, as .csv and Excel .csv. European number formats and other languages are covered by tests with invented data only. If your export fails, [send the header row](https://github.com/nextryus/negproof/issues/new/choose), without client data.

## Why I built this

I run Google Ads accounts at [nextry](https://nextry.ro). A bad negative fails silently: the search that used to convert stops showing up in the report, and nothing tells you. AI assistants now write these lists in seconds, so checking them became the slow part.

The first version also suggested negatives. It told the demo plumber to block "plumbing", so I removed that part. The reasoning and the non-goals are in [PRODUCT_SPEC.md](PRODUCT_SPEC.md).

## Roadmap

Nothing here is promised. The most requested one goes first:

- MCP tool, so an agent can call the check directly
- Google Ads Script that reads the report without an export
- Microsoft Ads reports
- npm package

[Open an issue](https://github.com/nextryus/negproof/issues/new/choose) with what you need, or follow [@lucianbudeanu](https://github.com/lucianbudeanu) for updates.

## Contributing

```sh
git clone https://github.com/nextryus/negproof.git && cd negproof
npm install
npm run check   # lint, types, tests
```

Plain JavaScript with types checked by TypeScript, no build step. The logic is in `src/analyze.js` and `src/negatives.js`. For the web page, run any static server in the root folder. Never attach a real client export to an issue or a pull request.

MIT license. Not affiliated with Google.
