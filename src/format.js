// @ts-check
/** Wording shared by the terminal and the web page, so both say the same thing. */

/** @typedef {import("./analyze.js").Finding} Finding */
/** @typedef {import("./analyze.js").Totals} Totals */

/** @type {Record<import("./analyze.js").Verdict, { title: string, meaning: string }>} */
export const VERDICTS = {
  "blocks-conversions": { title: "Blocks conversions", meaning: "these searches brought you conversions" },
  waste: { title: "Waste", meaning: "zero conversions, with enough clicks to make bad luck unlikely" },
  unproven: { title: "Unproven", meaning: "zero conversions, but too few clicks to blame the phrase" },
  "no-match": { title: "No match", meaning: "nothing that got a click matches" },
};

/** @param {string} currency */
export function money(currency) {
  const whole = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
    ...(currency === "" ? {} : { style: "currency", currency }),
  });
  return (/** @type {number} */ value) => whole.format(value);
}

const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** @param {number} value */
export const count = (value) => (value > 0 && value < 0.05 ? "<0.1" : decimal.format(value));

/** @param {number} n @param {string} noun */
export const plural = (n, noun) => `${count(n)} ${noun}${n === 1 ? "" : "s"}`;

/** @param {number} share */
export function percent(share) {
  if (share > 0 && share < 0.01) return "under 1%";
  if (share > 0.99 && share < 1) return "over 99%";
  return `${Math.round(share * 100)}%`;
}

/**
 * The result in one line.
 * @param {import("./analyze.js").CheckResult} result
 */
export function headline({ account, blocked, findings }) {
  const list = findings.length === 1 ? "This negative" : `These ${findings.length} negatives`;
  if (blocked.conversions > 0) {
    const share = percent(blocked.conversions / account.conversions);
    return `${list} would have blocked ${count(blocked.conversions)} of your ${plural(account.conversions, "conversion")} (${share}).`;
  }
  if (blocked.clicks === 0) return `${list} would not have blocked a single click in this report.`;
  return `${list} would have blocked ${plural(blocked.clicks, "click")} and none of your ${plural(account.conversions, "conversion")}.`;
}

/**
 * How much of the account the check could not see. Empty when the report does not say, or nothing is hidden.
 * @param {import("./parse.js").Report} report
 */
export function hiddenNote({ rows, hidden }) {
  if (!hidden || hidden.clicks === 0) return "";
  /** @param {"clicks" | "conversions"} field */
  const share = (field) => {
    const listed = rows.reduce((total, row) => total + row[field], 0);
    return percent(hidden[field] / (hidden[field] + listed));
  };
  const conversions = hidden.conversions > 0 ? ` and ${share("conversions")} of the conversions` : "";
  return (
    `Google does not list the searches behind ${share("clicks")} of the clicks${conversions}. ` +
    "This check can't see them, so the real loss can be higher."
  );
}

/**
 * Why the negative got its verdict.
 * @param {Finding} finding
 * @param {Totals} average
 * @param {(value: number) => string} cash
 */
export function explain(finding, average, cash) {
  const spent = `${cash(finding.cost)} on ${plural(finding.clicks, "click")}`;
  switch (finding.verdict) {
    case "blocks-conversions":
      return (
        `${plural(finding.conversions, "conversion")} from ${spent}. ` +
        `${cash(finding.cost / finding.conversions)} per conversion, your average is ${cash(average.cost / average.conversions)}.`
      );
    case "waste":
      return `${spent}, 0 conversions. A phrase that converts like your average would show zero ${percent(finding.luck)} of the time.`;
    case "unproven":
      return (
        `${spent}, 0 conversions. A phrase that converts like your average would show zero ${percent(finding.luck)} of the time. ` +
        `About ${plural(finding.clicksNeeded, "more click")} without a conversion would settle it.`
      );
    default:
      return "";
  }
}
