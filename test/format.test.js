// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { hiddenNote } from "../src/format.js";
import { parseReport } from "../src/parse.js";

/** @param {string} last */
const note = (last) => hiddenNote(parseReport(`Search term,Clicks,Cost,Conversions\nplumber,60,90,8\n${last}`));

test("says how much of the account the check could not see", () => {
  assert.match(note("Total: Other search terms,40,50,2"), /behind 40% of the clicks and 20% of the conversions\./);
  assert.match(note("Total: Other search terms,40,50,0"), /behind 40% of the clicks\./);
});

test("says nothing when the report does not, or when nothing is hidden", () => {
  assert.equal(note("Total: Search terms,60,90,8"), "");
  assert.equal(note("Total: Other search terms,0,0,0"), "");
});
