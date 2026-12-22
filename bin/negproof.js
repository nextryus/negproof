#!/usr/bin/env node
// @ts-check
import { readFileSync } from "node:fs";
import { parseArgs, styleText } from "node:util";
import { check } from "../src/analyze.js";
import { DEMO_NEGATIVES, DEMO_REPORT } from "../src/demo.js";
import { count, explain, headline, hiddenNote, money, plural, VERDICTS } from "../src/format.js";
import { parseNegatives } from "../src/negatives.js";
import { decode, InputError, parseReport } from "../src/parse.js";

const HELP = `negproof: check negative keywords against your own search terms before you add them

Usage
  negproof --demo                                 try it on made-up data
  negproof report.csv --check negatives.txt       check your list

Getting report.csv
  Google Ads > Insights and reports > Search terms > Download > .csv
  Use 60 to 90 days, with the columns Clicks, Cost and Conversions.

Options
  --check <file>       negatives, one per line: free, "free quote" or [free quote]
  --brand <names>      your brand, comma separated. Brand searches convert far more
                       often and make everything else look bad, so they are set aside
  --confidence <n>     how sure to be before calling a phrase waste (default 95)
  --columns <map>      column names if your Google Ads is not in English, for example
                       term=Suchbegriff,clicks=Klicks,cost=Kosten,conversions=Conversions
  --json               full result as JSON
  --paste              only the negatives proven to be waste, ready to paste
  -h, --help
  -v, --version

Use - instead of a file name to read from stdin.

Exit codes
  0  nothing on your list blocks a conversion
  1  at least one negative blocks conversions
  2  the input could not be read
`;

const FIELDS = ["term", "clicks", "cost", "conversions", "status", "keyword", "currency"];
const MAX_EXAMPLES = 3;

const color = process.stdout.isTTY === true && !process.env.NO_COLOR;
/** @param {Parameters<typeof styleText>[0]} style @param {string} text */
const paint = (style, text) => (color ? styleText(style, text) : text);

/** @type {Record<import("../src/analyze.js").Verdict, Parameters<typeof styleText>[0]>} */
const STYLES = {
  "blocks-conversions": ["bold", "red"],
  waste: ["bold", "green"],
  unproven: ["bold", "yellow"],
  "no-match": "bold",
};

/** @param {string} path */
function read(path) {
  try {
    return readFileSync(path === "-" ? 0 : path);
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    if (code === "ENOENT") throw new InputError(`There is no file called ${path}.`);
    if (code === "EISDIR") throw new InputError(`${path} is a folder, not a file.`);
    throw new InputError(`Can't read ${path} (${code}).`);
  }
}

/** @param {string | undefined} text */
function parseColumns(text) {
  /** @type {Record<string, string>} */
  const columns = {};
  for (const pair of text?.split(",") ?? []) {
    const at = pair.indexOf("=");
    const field = pair.slice(0, at).trim();
    if (at === -1 || !FIELDS.includes(field)) {
      throw new InputError(
        `Can't read "${pair}" in --columns. Write name=Column, where name is one of: ${FIELDS.join(", ")}.`,
      );
    }
    columns[field] = pair.slice(at + 1).trim();
  }
  return columns;
}

/** @param {string} text @param {number} indent */
function wrap(text, indent) {
  const width = Math.max(40, Math.min(process.stdout.columns ?? 88, 100) - indent);
  const lines = [""];
  for (const word of text.split(" ")) {
    const line = lines[lines.length - 1] ?? "";
    if (line !== "" && line.length + word.length + 1 > width) lines.push(word);
    else lines[lines.length - 1] = line === "" ? word : `${line} ${word}`;
  }
  return lines.map((line) => " ".repeat(indent) + line).join("\n");
}

/** @param {import("../src/analyze.js").Finding} finding */
function examples({ verdict, terms }) {
  const relevant = verdict === "blocks-conversions" ? terms.filter((term) => term.conversions > 0) : terms;
  const shown = relevant
    .slice(0, MAX_EXAMPLES)
    .map((term) => (term.conversions > 0 ? `${term.term} (${count(term.conversions)})` : term.term));
  const hidden = relevant.length - shown.length;
  return shown.join(", ") + (hidden > 0 ? `, and ${hidden} more` : "");
}

/**
 * @param {import("../src/analyze.js").Finding[]} findings
 * @param {import("../src/analyze.js").Baseline} baseline
 * @param {(value: number) => string} cash
 */
function printFindings(findings, baseline, cash) {
  for (const finding of findings) {
    console.log(`  ${paint("bold", finding.negative)}`);
    console.log(wrap(explain(finding, baseline, cash), 4));
    console.log(paint("dim", wrap(examples(finding), 4)));
    if (finding.conflict && finding.verdict !== "blocks-conversions") {
      console.log(wrap(`Careful: it would also block "${finding.conflict}", which you target.`, 4));
    }
  }
}

/** @param {import("../src/analyze.js").Baseline} baseline @param {(value: number) => string} cash */
function printBaseline(baseline, cash) {
  const aside = [
    baseline.brandTerms > 0 ? `${plural(baseline.brandTerms, "brand term")} set aside` : "",
    baseline.excludedTerms > 0 ? `${plural(baseline.excludedTerms, "term")} already excluded` : "",
  ].filter(Boolean);
  const text =
    `Judged against ${plural(baseline.terms, "search term")}: ${cash(baseline.cost)}, ${plural(baseline.clicks, "click")}, ` +
    `${plural(baseline.conversions, "conversion")}${aside.length > 0 ? ` (${aside.join(", ")})` : ""}. ` +
    `At ${count(baseline.confidence * 100)}% confidence a phrase needs ${plural(baseline.clicksToJudge, "click")} without a conversion to count as waste.`;
  console.log(paint("dim", wrap(text, 0)));
}

/** @param {string} title @param {string} meaning @param {Parameters<typeof styleText>[0]} style */
const section = (title, meaning, style) =>
  console.log(`\n${paint(style, title.toUpperCase())}  ${paint("dim", meaning)}`);

/**
 * @param {import("../src/analyze.js").CheckResult} result
 * @param {string} note
 * @param {(value: number) => string} cash
 */
function printCheck(result, note, cash) {
  console.log(paint("bold", headline(result)));
  if (note) console.log(wrap(note, 0));
  for (const verdict of /** @type {(keyof typeof VERDICTS)[]} */ (Object.keys(VERDICTS))) {
    const findings = result.findings.filter((finding) => finding.verdict === verdict);
    if (findings.length === 0) continue;
    section(VERDICTS[verdict].title, VERDICTS[verdict].meaning, STYLES[verdict]);
    if (verdict === "no-match") console.log(wrap(findings.map((finding) => finding.negative).join(", "), 2));
    else printFindings(findings, result.baseline, cash);
  }
  console.log();
  printBaseline(result.baseline, cash);
  if (result.findings.some((finding) => finding.verdict === "unproven")) {
    console.log(
      paint(
        "dim",
        wrap("Unproven is about the numbers only. If the meaning is clearly wrong for you, add it anyway.", 0),
      ),
    );
  }
}

/** @param {string[]} argv @returns {number} exit code */
function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      demo: { type: "boolean" },
      check: { type: "string" },
      brand: { type: "string" },
      confidence: { type: "string" },
      columns: { type: "string" },
      json: { type: "boolean" },
      paste: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });

  if (values.version) {
    console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
    return 0;
  }
  if (values.help || (!values.demo && positionals.length === 0)) {
    console.log(HELP);
    return values.help || argv.length === 0 ? 0 : 2;
  }
  if (positionals.length > 1)
    throw new InputError(`One report at a time, got ${positionals.length}: ${positionals.join(", ")}.`);
  if (values.demo && positionals.length > 0)
    throw new InputError("--demo uses its own report. Drop the file name, or drop --demo.");
  if (values.json && values.paste) throw new InputError("Choose --json or --paste, not both.");
  if (positionals[0] === "-" && values.check === "-")
    throw new InputError("Only one of the two files can come from stdin.");

  const path = positionals[0];
  if (path !== undefined && values.check === undefined) {
    throw new InputError(
      "Which negatives should be checked? Put them in a text file, one per line, and add --check negatives.txt",
    );
  }
  const report = parseReport(path === undefined ? DEMO_REPORT : decode(read(path)), parseColumns(values.columns));
  const options = {
    brand: values.brand?.split(",") ?? [],
    confidence: values.confidence === undefined ? 0.95 : Number(values.confidence) / 100,
  };
  const cash = money(report.currency);
  const list = values.check === undefined ? DEMO_NEGATIVES : decode(read(values.check));

  if (values.demo && !values.json && !values.paste) {
    console.log(paint("dim", "Demo: a made-up plumbing company and a list of negatives that looks reasonable.\n"));
  }

  const result = check(report.rows, parseNegatives(list), options);
  if (values.json)
    console.log(JSON.stringify({ currency: report.currency, hidden: report.hidden, ...result }, null, 2));
  else if (values.paste) {
    for (const finding of result.findings)
      if (finding.verdict === "waste" && !finding.conflict) console.log(finding.negative);
  } else printCheck(result, hiddenNote(report), cash);
  return !values.demo && result.blocked.conversions > 0 ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  const isUsage = error instanceof TypeError && String(/** @type {any} */ (error).code).startsWith("ERR_PARSE_ARGS");
  if (!(error instanceof InputError) && !isUsage) throw error;
  console.error(error.message);
  if (isUsage) console.error("See negproof --help");
  if (error instanceof InputError && error.aboutColumns) {
    console.error(
      "If your Google Ads is not in English, name the columns, for example:\n" +
        "  --columns term=Suchbegriff,clicks=Klicks,cost=Kosten,conversions=Conversions",
    );
  }
  process.exitCode = 2;
}
