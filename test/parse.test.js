// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { decimalSeparator, decode, InputError, parseReport, toNumber } from "../src/parse.js";

const HEADER = "Search term,Clicks,Cost,Conversions";

test("skips the title, the date range and the summary rows", () => {
  const { rows } = parseReport(
    [
      "Search terms report",
      '"October 1, 2026 - November 30, 2026"',
      HEADER,
      'plumber denver,"1,204","2,098.80",15.00',
      "Total: Search terms,9999,9999,9999",
      "Other search terms,9999,9999,9999",
    ].join("\n"),
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    term: "plumber denver",
    clicks: 1204,
    cost: 2098.8,
    conversions: 15,
    status: "",
    keyword: "",
  });
});

test("reads the layout of a real manager account download", () => {
  // Header and summary rows as Google Ads writes them (December 2026). The search terms are invented.
  const { rows, currency } = parseReport(
    [
      "Search terms report",
      "1 November 2026 - 30 November 2026",
      "Search term,Match type,Added/Excluded,Campaign,Ad group,Currency code,TrueView avg. CPV,Avg. CPV (Converted currency),Clicks,Impr.,CTR,Avg. CPC,Avg. CPC (Converted currency),Cost,Cost (Converted currency),Campaign type,Account,Conv. rate,Conversions,Cost / conv.,Cost (Converted currency)/conv.,Converted currency code",
      'plumber denver,Exact match,Added / Excluded,Search,Plumber,USD,0,0,"1,204","9,310",12.93%,1.74,1.60,"2,098.80","1,930.90",Search,Demo,1.25%,15.00,139.92,128.73,EUR',
      "plumber jobs,Phrase match (close variant),Excluded,Search,Plumber,USD,0,0,3,40,7.50%,2.00,1.84,6.00,5.52,Search,Demo,0.00%,0.00,0.00,0,EUR",
      "Total: Search,,,,,EUR,0,0,0,0, --,0,0,0,0,Search,,0.00%,0.00,0,0,EUR",
      'Total: Search,,,,,USD,0,0,"5,000","50,000",10.00%,0,1.30,0,6500.00,Search,,2.00%,100.00,0,65.00,EUR',
    ].join("\n"),
  );
  assert.equal(currency, "USD");
  assert.deepEqual(
    rows.map(({ clicks, cost, conversions, status }) => [clicks, cost, conversions, status]),
    [
      [1204, 2098.8, 15, "added / excluded"],
      [3, 6, 0, "excluded"],
    ],
  );
});

test("reads how much Google left out", () => {
  const header = `${HEADER},Currency code`;
  const line = "plumber,10,20.00,1.00,USD";
  /** @param {string[]} lines */
  const hidden = (...lines) => parseReport([header, line, ...lines].join("\n")).hidden;
  assert.deepEqual(hidden('Total: Other search terms,"2,436",0,62.50,USD', "Total: Other search terms,7,0,3.00,EUR"), {
    clicks: 2436,
    conversions: 62.5,
  });
  assert.deepEqual(hidden("Other search terms,5,9.00,0.00,"), { clicks: 5, conversions: 0 });
  assert.equal(hidden("Total: Search terms,10,20.00,1.00,USD"), null);
  assert.equal(hidden("Total: Other search terms,n/a,0,0,USD"), null);
});

test('reads the "Excel .csv" download: UTF-16 with tabs', () => {
  const text = `\uFEFF${HEADER.replaceAll(",", "\t")}\ncafé près de moi\t10\t5.50\t1`;
  const { rows } = parseReport(decode(new Uint8Array(Buffer.from(text, "utf16le"))));
  assert.equal(rows[0]?.term, "café près de moi");
  assert.equal(rows[0]?.cost, 5.5);
});

test("reads European numbers and custom column names", () => {
  const text = "Suchbegriff;Klicks;Kosten;Conversions\nklempner;1.204;2.098,80;1,5";
  const { rows } = parseReport(text, { term: "Suchbegriff", clicks: "Klicks", cost: "Kosten" });
  assert.deepEqual([rows[0]?.clicks, rows[0]?.cost, rows[0]?.conversions], [1204, 2098.8, 1.5]);
});

test("converts API micros to money", () => {
  const { rows } = parseReport(
    "search_term_view.search_term,metrics.clicks,metrics.cost_micros,metrics.conversions\nplumber,3,4500000,0.5",
  );
  assert.equal(rows[0]?.cost, 4.5);
});

test("keeps commas, quotes and line breaks inside quoted cells", () => {
  const { rows } = parseReport(`${HEADER}\r\n"plumber, ""the best""\nin town",1,2.00,0\r\n`);
  assert.equal(rows[0]?.term, 'plumber, "the best"\nin town');
});

test("detects the decimal separator from the whole file", () => {
  assert.equal(decimalSeparator(["1,204", "12.50"]), ".");
  assert.equal(decimalSeparator(["1.204", "12,50"]), ",");
  assert.equal(decimalSeparator(["1.234.567"]), ",");
  assert.equal(decimalSeparator(["1,234,567"]), ".");
  assert.equal(decimalSeparator(["0,333"]), ",");
  assert.equal(decimalSeparator(["10", "20"]), ".");
});

test("reads empty markers as zero and rejects text", () => {
  assert.equal(toNumber("--", "."), 0);
  assert.equal(toNumber("", "."), 0);
  assert.equal(toNumber("1 204,5", ","), 1204.5);
  assert.ok(Number.isNaN(toNumber("abc", ".")));
});

test("explains what is wrong with the input", () => {
  /** @type {[string, RegExp][]} */
  const cases = [
    ["", /empty/],
    ["hello\nworld", /No search terms table/],
    ["Search term,Clicks,Cost\nplumber,1,2", /Missing column: conversions/],
    [HEADER, /no search terms in it/],
    [`${HEADER}\nplumber,many,2,0`, /Can't read "many" as clicks for the search term "plumber"/],
    [`${HEADER},Currency code\na,1,2,0,USD\nb,1,2,0,EUR`, /mixes currencies/],
  ];
  for (const [text, message] of cases) {
    assert.throws(
      () => parseReport(text),
      (error) => error instanceof InputError && message.test(error.message),
    );
  }
  assert.throws(() => decode(new Uint8Array([0x50, 0x4b, 3, 4])), /\.xlsx/);
});
