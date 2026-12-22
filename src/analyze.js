// @ts-check
/**
 * Two questions about a negative keyword, answered from a search terms report:
 *   1. Would it have blocked a query that converted?
 *   2. If not, is zero conversions meaningful, or are there too few clicks to tell?
 */

import { blocks, parseNegative, toQuery } from "./negatives.js";
import { InputError } from "./parse.js";

/** @typedef {import("./parse.js").Row} Row */
/** @typedef {import("./negatives.js").Negative} Negative */
/** @typedef {import("./negatives.js").Query} Query */

/** @typedef {{ term: string, clicks: number, cost: number, conversions: number }} MatchedTerm */
/** @typedef {"blocks-conversions" | "waste" | "unproven" | "no-match"} Verdict */

/**
 * @typedef {object} Finding
 * @property {string} negative     As you would paste it into Google Ads
 * @property {Verdict} verdict
 * @property {number} clicks
 * @property {number} cost
 * @property {number} conversions
 * @property {number} luck         Chance of zero conversions on these clicks if they converted like the rest
 * @property {number} clicksNeeded More clicks without a conversion before the verdict can be "waste"
 * @property {string} conflict     Your own keyword or added term that it would block, "" if none
 * @property {MatchedTerm[]} terms Queries it matches, converting ones first, then by cost
 */

/**
 * @typedef {object} Baseline
 * @property {number} clicks
 * @property {number} cost
 * @property {number} conversions
 * @property {number} terms
 * @property {number} brandTerms    Set aside because they contain the brand
 * @property {number} excludedTerms Set aside because you already exclude them
 * @property {number} confidence
 * @property {number} clicksToJudge Clicks without a conversion before "waste" is possible
 */

/** @typedef {{ clicks: number, cost: number, conversions: number }} Totals */
/** @typedef {{ brand?: string[], confidence?: number }} Options */

/**
 * @typedef {object} CheckResult
 * @property {Baseline} baseline
 * @property {Totals} account       Everything still running, brand included
 * @property {Totals} blocked       What the whole list would have blocked, overlaps counted once
 * @property {Finding[]} findings
 */

/** @typedef {{ row: Row, query: Query, judged: boolean }} Entry */

/**
 * If these clicks converted like all the others, the chance that none of the conversions landed on
 * them. It uses the report's own totals, so few conversions automatically means more clicks needed.
 * @param {number} clicks
 * @param {number} totalClicks
 * @param {number} conversions
 */
export const chanceOfZero = (clicks, totalClicks, conversions) => Math.max(0, 1 - clicks / totalClicks) ** conversions;

/** @param {{ clicks: number, cost: number, conversions: number }[]} items @returns {Totals} */
const sum = (items) =>
  items.reduce(
    (total, item) => ({
      clicks: total.clicks + item.clicks,
      cost: total.cost + item.cost,
      conversions: total.conversions + item.conversions,
    }),
    { clicks: 0, cost: 0, conversions: 0 },
  );

/**
 * @param {Row[]} rows
 * @param {Options} options
 */
function prepare(rows, options) {
  const confidence = options.confidence ?? 0.95;
  if (!(confidence >= 0.5 && confidence <= 0.999)) throw new InputError("Confidence must be between 50 and 99.9.");
  const brands = (options.brand ?? []).flatMap((name) => parseNegative(`"${name.replaceAll('"', "")}"`) ?? []);

  /** @type {Entry[]} */
  const live = [];
  let brandTerms = 0;
  let excludedTerms = 0;
  for (const row of rows) {
    if (row.status === "excluded") {
      excludedTerms++;
      continue;
    }
    const query = toQuery(row.term);
    const isBrand = brands.some((name) => blocks(name, query));
    if (isBrand) brandTerms++;
    live.push({ row, query, judged: !isBrand });
  }

  const judged = live.filter((entry) => entry.judged);
  const totals = sum(judged.map((entry) => entry.row));
  if (totals.clicks === 0)
    throw new InputError("None of these search terms has a click, so there is nothing to judge.");
  if (totals.conversions === 0) {
    throw new InputError(
      "The report shows 0 conversions, so wasted clicks and broken conversion tracking look the same. " +
        "Check that tracking works, or export a longer period.",
    );
  }

  /** @type {Baseline} */
  const baseline = {
    ...totals,
    terms: judged.length,
    brandTerms,
    excludedTerms,
    confidence,
    clicksToJudge: Math.ceil(totals.clicks * (1 - (1 - confidence) ** (1 / totals.conversions))),
  };
  return { live, judged, baseline };
}

/**
 * @param {string} negative
 * @param {Entry[]} matched
 * @param {Baseline} baseline
 * @param {string} conflict
 * @returns {Finding}
 */
function judge(negative, matched, baseline, conflict) {
  const totals = sum(matched.map((entry) => entry.row));
  const judgedClicks = sum(matched.filter((entry) => entry.judged).map((entry) => entry.row)).clicks;
  const luck = chanceOfZero(judgedClicks, baseline.clicks, baseline.conversions);

  /** @type {Verdict} */
  let verdict = "unproven";
  if (totals.conversions > 0) verdict = "blocks-conversions";
  else if (totals.clicks === 0) verdict = "no-match";
  else if (luck <= 1 - baseline.confidence) verdict = "waste";

  /** @type {Map<string, MatchedTerm>} */
  const terms = new Map();
  for (const { row } of matched) {
    const { term, clicks, cost, conversions } = row;
    const seen = terms.get(term);
    if (!seen) terms.set(term, { term, clicks, cost, conversions });
    else {
      seen.clicks += clicks;
      seen.cost += cost;
      seen.conversions += conversions;
    }
  }

  return {
    negative,
    verdict,
    ...totals,
    luck,
    clicksNeeded: verdict === "unproven" ? Math.max(1, baseline.clicksToJudge - judgedClicks) : 0,
    conflict,
    terms: [...terms.values()].sort(
      (a, b) => b.conversions - a.conversions || b.cost - a.cost || a.term.localeCompare(b.term),
    ),
  };
}

const VERDICT_ORDER = ["blocks-conversions", "waste", "unproven", "no-match"];

/**
 * @param {Row[]} rows
 * @param {Negative[]} negatives
 * @param {Options} [options]
 * @returns {CheckResult}
 */
export function check(rows, negatives, options = {}) {
  const { live, baseline } = prepare(rows, options);
  const targets = targetedTexts(rows).map((text) => ({ text, query: toQuery(text) }));
  /** @type {Set<Entry>} */
  const blocked = new Set();

  const findings = negatives.map((negative) => {
    const matched = live.filter((entry) => blocks(negative, entry.query));
    for (const entry of matched) blocked.add(entry);
    const conflict = targets.find((target) => blocks(negative, target.query))?.text ?? "";
    return judge(negative.text, matched, baseline, conflict);
  });
  findings.sort(
    (a, b) =>
      VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict) ||
      b.conversions - a.conversions ||
      b.cost - a.cost,
  );

  return {
    baseline,
    account: sum(live.map((entry) => entry.row)),
    blocked: sum([...blocked].map((entry) => entry.row)),
    findings,
  };
}

/**
 * Keywords in the report, plus search terms marked as added.
 * @param {Row[]} rows
 */
function targetedTexts(rows) {
  /** @type {Set<string>} */
  const texts = new Set();
  for (const row of rows) {
    if (row.keyword !== "") texts.add(row.keyword);
    if (row.status.includes("added")) texts.add(row.term);
  }
  return [...texts];
}
