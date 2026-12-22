// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { chanceOfZero, check } from "../src/analyze.js";
import { DEMO_NEGATIVES, DEMO_REPORT } from "../src/demo.js";
import { parseNegatives } from "../src/negatives.js";
import { parseReport } from "../src/parse.js";

/** @typedef {import("../src/parse.js").Row} Row */

/** @param {string} term @param {number} clicks @param {number} conversions @param {Partial<Row>} [extra] @returns {Row} */
const row = (term, clicks, conversions, extra) => ({
  term,
  clicks,
  cost: clicks * 2,
  conversions,
  status: "none",
  keyword: "",
  ...extra,
});

/** @param {Row[]} rows @param {string} list @param {import("../src/analyze.js").Options} [options] */
const verdicts = (rows, list, options) =>
  Object.fromEntries(check(rows, parseNegatives(list), options).findings.map((f) => [f.negative, f.verdict]));

/** Small seeded generator, so a failure can be reproduced. @param {number} seed */
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test("gives each negative the right verdict", () => {
  const rows = [
    row("plumber denver", 900, 50),
    row("free estimate", 20, 2),
    row("plumber jobs", 80, 0),
    row("cheap plumber", 5, 0),
  ];
  assert.deepEqual(verdicts(rows, "free\njobs\ncheap\nschool"), {
    free: "blocks-conversions",
    jobs: "waste",
    cheap: "unproven",
    school: "no-match",
  });
});

test("the demo loses 15 of 84 conversions", () => {
  const { account, blocked } = check(parseReport(DEMO_REPORT).rows, parseNegatives(DEMO_NEGATIVES));
  assert.equal(blocked.conversions, 15);
  assert.equal(account.conversions, 84);
});

test("counts a query once when two negatives match it", () => {
  const { blocked } = check([row("free cheap plumber", 10, 2), row("plumber", 90, 8)], parseNegatives("free\ncheap"));
  assert.deepEqual(blocked, { clicks: 10, cost: 20, conversions: 2 });
});

test("clicksNeeded is the point where unproven turns into waste", () => {
  // The rest of the account stays the same, so the totals move with the phrase: allow a small gap.
  const rows = [row("plumber", 10000, 300), row("jobs", 20, 0)];
  const need = check(rows, parseNegatives("jobs")).findings[0]?.clicksNeeded ?? 0;
  assert.equal(verdicts([row("plumber", 10000, 300), row("jobs", 20 + need + 1, 0)], "jobs").jobs, "waste");
  assert.equal(verdicts([row("plumber", 10000, 300), row("jobs", 20 + need - 2, 0)], "jobs").jobs, "unproven");
});

test("brand terms leave the average but are still protected", () => {
  const rows = [
    row("acme plumbing", 100, 60),
    row("acme reviews", 5, 1),
    row("plumber", 500, 5),
    row("plumber jobs", 60, 0),
  ];
  assert.equal(verdicts(rows, "jobs").jobs, "waste");
  assert.deepEqual(verdicts(rows, "jobs\nreviews", { brand: ["Acme"] }), {
    jobs: "unproven",
    reviews: "blocks-conversions",
  });
});

test("terms you already exclude do not count", () => {
  const rows = [row("plumber", 100, 10), row("plumber jobs", 500, 0, { status: "excluded" })];
  const result = check(rows, parseNegatives("jobs"));
  assert.equal(result.findings[0]?.verdict, "no-match");
  assert.equal(result.baseline.excludedTerms, 1);
});

test("warns when a negative would block your own keyword", () => {
  const rows = [row("plumber", 900, 50), row("plumbing jobs", 90, 0, { keyword: "plumbing jobs" })];
  assert.equal(check(rows, parseNegatives("jobs")).findings[0]?.conflict, "plumbing jobs");
});

test("refuses to judge without clicks or conversions", () => {
  assert.throws(() => check([row("plumber", 0, 0)], parseNegatives("free")), /nothing to judge/);
  assert.throws(() => check([row("plumber", 500, 0)], parseNegatives("free")), /conversion tracking/);
  assert.throws(() => check([row("plumber", 9, 1)], parseNegatives("free"), { confidence: 1 }), /between 50 and 99.9/);
  assert.throws(
    () => check([row("plumber", 9, 1)], parseNegatives("free"), { confidence: Number.NaN }),
    /between 50 and 99.9/,
  );
});

test("handles a phrase that has every click", () => {
  assert.equal(chanceOfZero(100, 100, 5), 0);
  assert.equal(chanceOfZero(0, 100, 5), 1);
});

test("the formula matches a simulation", () => {
  const next = random(7);
  const runs = 20000;
  let zero = 0;
  for (let run = 0; run < runs; run++) {
    let hit = false;
    for (let conversion = 0; conversion < 20; conversion++) if (next() < 0.1) hit = true;
    if (!hit) zero++;
  }
  assert.ok(Math.abs(zero / runs - chanceOfZero(100, 1000, 20)) < 0.01);
});

test("agrees with a naive matcher on 300 random reports", () => {
  const vocabulary = ["plumber", "free", "jobs", "denver", "cost", "near", "me", "café", "how", "to"];
  let blockedSomething = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const next = random(seed);
    /** @param {number} max */
    const sentence = (max) =>
      Array.from({ length: 1 + Math.floor(next() * max) }, () => vocabulary[Math.floor(next() * vocabulary.length)]);
    const rows = Array.from({ length: 40 }, () =>
      row(sentence(5).join(" "), 1 + Math.floor(next() * 40), next() < 0.2 ? Math.ceil(next() * 4) : 0),
    );
    rows.push(row("plumber", 50, 5));
    const broad = sentence(2);
    const phrase = sentence(2);
    const lost = rows.filter(({ term }) => {
      const tokens = term.split(" ");
      const hasPhrase = tokens.some((_, at) => phrase.every((word, i) => tokens[at + i] === word));
      return broad.every((word) => tokens.includes(String(word))) || hasPhrase;
    });
    const expected = lost.reduce((total, { conversions }) => total + conversions, 0);
    const { blocked } = check(rows, parseNegatives(`${broad.join(" ")}\n"${phrase.join(" ")}"`));
    assert.equal(blocked.conversions, expected, `seed ${seed}`);
    if (expected > 0) blockedSomething++;
  }
  assert.ok(blockedSomething > 100);
});
