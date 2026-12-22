// @ts-check
/** Made-up data for a made-up plumbing company, laid out like a Google Ads export. */

/** search term | match type | added/excluded | keyword | clicks | cost | conversions */
const TERMS = `
plumber near me|Exact match|Added|plumber near me|212|2,098.80|15.00
emergency plumber denver|Exact match|Added|emergency plumber denver|148|2,146.00|14.00
plumber denver|Phrase match|Added|plumber denver|131|1,362.40|8.00
24/7 plumber denver|Phrase match|None|plumber denver|44|602.80|4.00
drain cleaning denver|Phrase match|Added|drain cleaning denver|96|825.60|6.00
clogged drain service|Broad match|None|drain cleaning denver|41|340.30|2.00
water heater repair denver|Exact match|Added|water heater repair denver|83|913.00|6.00
water heater replacement cost|Broad match|None|water heater repair denver|58|574.20|4.00
cost to replace water heater denver|Broad match|None|water heater repair denver|22|228.80|2.00
how much does a plumber cost|Broad match|None|plumber near me|37|281.20|0.00
plumber cost per hour|Broad match|None|plumber near me|24|175.20|1.00
free estimate plumber denver|Broad match|None|plumber denver|33|346.50|4.00
plumber free quote|Broad match|None|plumber near me|19|182.40|2.00
free plumbing inspection|Broad match|None|plumber denver|12|98.40|0.00
free plumbing courses|Broad match|None|plumber denver|8|44.00|0.00
best plumber denver reviews|Broad match|None|plumber denver|27|286.20|2.00
plumbing company reviews|Broad match|None|plumber near me|16|121.60|0.00
how to unclog a drain|Broad match|None|drain cleaning denver|34|197.20|0.00
how to fix a leaking faucet|Broad match|None|plumber near me|21|111.30|0.00
how to replace a water heater|Broad match|None|water heater repair denver|17|107.10|0.00
how to snake a toilet|Broad match|None|drain cleaning denver|11|58.30|0.00
plumber jobs denver|Broad match|None|plumber denver|29|159.50|0.00
plumbing jobs near me|Broad match|None|plumber near me|26|135.20|0.00
apprentice plumber jobs|Broad match|None|plumber near me|14|67.20|0.00
plumber salary colorado|Broad match|None|plumber denver|13|58.50|0.00
cheap plumber near me|Broad match|None|plumber near me|18|149.40|0.00
cheap drain cleaning|Broad match|None|drain cleaning denver|9|71.10|0.00
diy drain cleaning|Broad match|None|drain cleaning denver|12|63.60|0.00
diy water heater install|Broad match|None|water heater repair denver|7|42.70|0.00
water heater parts|Broad match|None|water heater repair denver|23|138.00|0.00
faucet parts store|Broad match|None|plumber near me|10|47.00|0.00
sewer line repair denver|Phrase match|None|drain cleaning denver|39|577.20|3.00
burst pipe repair|Broad match|None|emergency plumber denver|31|465.00|3.00
toilet installation denver|Broad match|None|plumber denver|28|271.60|2.00
gas line plumber|Broad match|None|plumber near me|17|183.60|1.00
sump pump installation|Broad match|None|plumber denver|14|138.60|1.00
plumber open sunday|Broad match|None|plumber near me|19|228.00|2.00
plumber aurora co|Broad match|None|plumber denver|23|225.40|1.00
plumber lakewood co|Broad match|None|plumber denver|18|171.00|1.00
plumbing supply store|Broad match|Excluded|plumber near me|21|94.50|0.00
`;

const HEADER = "Search term,Match type,Added/Excluded,Keyword,Clicks,Currency code,Cost,Conversions";

export const DEMO_REPORT = [
  "Search terms report",
  '"October 1, 2026 - November 30, 2026"',
  HEADER,
  ...TERMS.trim()
    .split("\n")
    .map((line) => {
      const [term, match, status, keyword, clicks, cost, conversions] = line.split("|");
      return `${term},${match},${status},${keyword},${clicks},USD,"${cost}",${conversions}`;
    }),
  'Total: Search terms,,,,"1,465",USD,"14,388.40",84.00',
  'Total: Other search terms,,,,628,USD,"5,904.10",21.00',
].join("\n");

export const DEMO_NEGATIVES = `free
cheap
jobs
salary
diy
how to
cost
reviews
parts
school`;
