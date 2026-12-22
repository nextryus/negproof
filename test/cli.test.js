// @ts-check
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DEMO_NEGATIVES, DEMO_REPORT } from "../src/demo.js";

const BIN = fileURLToPath(new URL("../bin/negproof.js", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "negproof-"));
after(() => rmSync(dir, { recursive: true }));

const report = join(dir, "report.csv");
const list = join(dir, "negatives.txt");
writeFileSync(report, DEMO_REPORT);
writeFileSync(list, DEMO_NEGATIVES);

/** @param {string[]} args @param {string} [input] */
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", input: input ?? "" });

test("--demo shows the result and exits 0", () => {
  const { status, stdout } = run(["--demo"]);
  assert.equal(status, 0);
  assert.match(stdout, /would have blocked 15 of your 84 conversions \(18%\)/);
  assert.match(stdout, /behind 30% of the clicks and 20% of the conversions/);
  assert.ok(!stdout.includes("\u001b["), "no colors when piped");
});

test("--check exits 1 when a negative blocks conversions, 0 when none does", () => {
  assert.equal(run([report, "--check", list]).status, 1);
  const { status, stdout } = run([report, "--check", "-"], "jobs\n");
  assert.equal(status, 0);
  assert.match(stdout, /none of your 84 conversions/);
});

test("reads the report from stdin", () => {
  assert.equal(run(["-", "--check", list], DEMO_REPORT).status, 1);
});

test("--paste prints only what is proven, nothing else", () => {
  assert.equal(run([report, "--check", list, "--paste"]).stdout, "how to\njobs\n");
});

test("--json is valid and complete", () => {
  const result = JSON.parse(run([report, "--check", list, "--json"]).stdout);
  assert.equal(result.currency, "USD");
  assert.deepEqual(result.hidden, { clicks: 628, conversions: 21 });
  assert.equal(result.findings.length, 10);
  assert.equal(result.findings[0].verdict, "blocks-conversions");
});

test("mistakes get a message and exit 2, never a stack trace", () => {
  const cases = [
    [report],
    ["missing.csv", "--check", list],
    [dir, "--check", list],
    [report, "--check", "missing.txt"],
    [report, "--nope"],
    [report, "--confidence", "abc"],
    [report, "--columns", "foo"],
    [report, "extra.csv"],
    [report, "--demo"],
    [report, "--json", "--paste"],
    ["-", "--check", "-"],
  ];
  for (const args of cases) {
    const { status, stderr } = run(args);
    assert.equal(status, 2, args.join(" "));
    assert.ok(stderr.length > 0 && !/\n\s+at /.test(stderr), `${args.join(" ")}: ${stderr}`);
  }
});
