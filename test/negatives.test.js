// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { blocks, parseNegative, parseNegatives, toQuery } from "../src/negatives.js";

/** @param {string} negative @param {string} term */
function hits(negative, term) {
  const parsed = parseNegative(negative);
  assert.ok(parsed);
  return blocks(parsed, toQuery(term));
}

test("broad: every word, any order, whole words only", () => {
  assert.ok(hits("free quote", "quote for a free repair"));
  assert.ok(!hits("free quote", "free repair"));
  assert.ok(!hits("free", "freedom plumbing"));
});

test("phrase: side by side and in order", () => {
  assert.ok(hits('"free quote"', "plumber free quote denver"));
  assert.ok(!hits('"free quote"', "quote free"));
  assert.ok(!hits('"free quote"', "free plumber quote"));
});

test("exact: the whole query", () => {
  assert.ok(hits("[free quote]", "Free Quote"));
  assert.ok(!hits("[free quote]", "free quote denver"));
});

test("does not match plurals, and accents matter", () => {
  assert.ok(!hits("job", "plumber jobs"));
  assert.ok(!hits("cafe", "café near me"));
  assert.ok(hits("café", "Café near me"));
});

test("reads 24/7 both ways", () => {
  assert.ok(hits("24", "24/7 plumber"));
  assert.ok(hits("24/7", "24/7 plumber"));
  assert.ok(hits('"24 7"', "24/7 plumber"));
  assert.ok(hits("drop", "drop-off laundry"));
});

test("reads a list: comments, blanks, repeats, curly quotes, Windows line ends", () => {
  const list = parseNegatives("\uFEFF# from the review\r\nfree\r\n\r\nFREE\r\n“free quote”\r\n[jobs]\r\n...\r\n");
  assert.deepEqual(
    list.map(({ plain, match }) => [plain, match]),
    [
      ["free", "broad"],
      ["free quote", "phrase"],
      ["jobs", "exact"],
    ],
  );
  assert.throws(() => parseNegatives("# nothing\n"), /empty/);
});
