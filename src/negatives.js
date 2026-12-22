// @ts-check
/**
 * Negative keywords the way Google Ads matches them:
 *   free estimate      broad: every word present, any order
 *   "free estimate"    phrase: the words side by side, in order
 *   [free estimate]    exact: the whole query
 * Negatives do not match plurals or synonyms, so neither do we.
 * https://support.google.com/google-ads/answer/2453972
 */
import { InputError } from "./parse.js";

/** @typedef {"broad" | "phrase" | "exact"} MatchType */
/** @typedef {{ text: string, match: MatchType, plain: string, split: string }} Negative */
/** @typedef {{ plain: string, split: string, words: Set<string> }} Query */

/**
 * Lower case words. Accents and & stay, because Google treats them as different keywords.
 * @param {string} text
 * @returns {string[]}
 */
export function words(text) {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}&]+|[^\p{L}\p{M}\p{N}&]+$/gu, ""))
    .filter((word) => word !== "");
}

/**
 * Same, but "24/7" becomes "24 7". Both readings are checked and either one counts as blocked:
 * a false warning costs less than a lost customer.
 * @param {string} text
 */
export const splitWords = (text) => words(text.replace(/[^\p{L}\p{M}\p{N}&]+/gu, " "));

/**
 * @param {string} term
 * @returns {Query}
 */
export function toQuery(term) {
  const plain = words(term);
  const split = splitWords(term);
  return { plain: plain.join(" "), split: split.join(" "), words: new Set([...plain, ...split]) };
}

/**
 * @param {string} line
 * @returns {Negative | null} null when there is no word in it
 */
export function parseNegative(line) {
  const text = line.trim().replace(/[“”„]/g, '"');
  /** @type {MatchType} */
  let match = "broad";
  if (/^\[.*\]$/.test(text)) match = "exact";
  else if (/^".*"$/.test(text)) match = "phrase";
  const plain = words(text).join(" ");
  return plain === "" ? null : { text, match, plain, split: splitWords(text).join(" ") };
}

/**
 * One negative per line. Blank lines and lines starting with # are skipped, repeats are dropped.
 * @param {string} text
 * @returns {Negative[]}
 */
export function parseNegatives(text) {
  /** @type {Map<string, Negative>} */
  const list = new Map();
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    const negative = parseNegative(line);
    if (negative) list.set(`${negative.match}:${negative.plain}`, negative);
  }
  if (list.size === 0) throw new InputError("The list of negatives is empty. Write one per line.");
  return [...list.values()];
}

/**
 * @param {Negative} negative
 * @param {Query} query
 */
export function blocks(negative, query) {
  if (negative.match === "exact") return query.plain === negative.plain || query.split === negative.split;
  if (negative.match === "phrase") {
    return ` ${query.plain} `.includes(` ${negative.plain} `) || ` ${query.split} `.includes(` ${negative.split} `);
  }
  /** @param {string} text */
  const hasAll = (text) => text.split(" ").every((word) => query.words.has(word));
  return hasAll(negative.plain) || hasAll(negative.split);
}
