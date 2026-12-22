# negproof v0.1 product spec

## Who and what

**User:** the person who adds negative keywords to a Google Ads account: a freelancer, a small agency, an in-house marketer, or a developer wiring an AI agent to an ads account.

**Job:** "I have a list of negatives, from a search terms review or from an AI assistant. Tell me which ones will cost me customers before I add them."

**Why it hurts:** a bad negative fails silently. The converting query stops showing up in the search terms report, so nothing in the account tells you what you lost. AI assistants now produce these lists in seconds, which makes the review the slow part.

## Validation: the honest version

| Question | Answer |
|---|---|
| Hair on fire? | Not for everyone. It is a weekly chore with an expensive failure mode. It becomes urgent when an agent writes negatives with nobody reading them. |
| Top reason to ignore it | "I can eyeball this." The demo has to show a reasonable-looking list losing real conversions within seconds. |
| Second reason | Exporting a CSV by hand. Accepted for v1: API access needs a developer token and an OAuth setup, which kills a 30-second trial. |
| What already exists | Hosted MCP servers that connect an account, n-gram scripts and paid suites. The free n-gram tools we looked at use click or cost cutoffs. We did not find one that tests whether zero conversions is just luck. |

**What we cut while building:** the first version also suggested negatives on its own. It failed twice. On three real accounts it could prove almost nothing at 95% confidence, because small accounts rarely have the data. On the demo account it proposed blocking "plumbing" for a plumber: correct arithmetic, terrible advice. Deciding what a phrase means is the user's job. Showing what it costs is ours.

## The one feature

`negproof report.csv --check negatives.txt` gives each negative one verdict:

- **blocks conversions:** it matches queries that converted, listed with their count and cost
- **waste:** zero conversions, and luck is an unlikely explanation
- **unproven:** zero conversions, but too few clicks to tell, with the clicks still needed
- **no match:** it matches nothing that got a click

**30-second aha:** open the web page or run `--demo`. A sensible list for a plumber turns out to block a visible share of the conversions.

## Non-goals for v1

- No suggested negatives (see above)
- No Google Ads API, OAuth, login or stored data
- No changes to any account: read a file, print a verdict
- No AI calls, no relevance scoring, no "audit score"
- No MCP server until someone asks for it with a use case (`--json` and exit codes cover agents)
- No Performance Max channel analysis, no bidding or budget advice
- No verdict on queries that convert at a bad cost: we show the numbers, the user decides

## 72-hour thresholds

Counted from the first public post. Stars from friends, clients and the team do not count.

| Signal | Go | Pivot | Kill |
|---|---|---|---|
| Stars from strangers | 25 or more | 5 to 24 | under 5 |
| Issues or replies describing a real report | 3 or more | 1 or 2 | 0 |
| Someone ran it on their own export | 5 or more | 1 to 4 | 0 |
| Request for the same missing thing | 2 people | mixed | none |

- **Go** (2 or more rows): publish to npm, build the most requested input or integration.
- **Pivot:** people like the check but not the CSV: ship it as an MCP tool or a Google Ads Script.
- **Kill:** leave the repo up as a finished utility and stop spending time on it.

A post that fewer than about 500 people saw is a distribution failure, not a verdict on the product. Repost once elsewhere before deciding.
