// @ts-check
import { check } from "../src/analyze.js";
import { DEMO_NEGATIVES, DEMO_REPORT } from "../src/demo.js";
import { count, explain, headline, hiddenNote, money, plural, VERDICTS } from "../src/format.js";
import { parseNegatives, splitWords } from "../src/negatives.js";
import { decode, InputError, parseReport } from "../src/parse.js";

/** @typedef {import("../src/analyze.js").Finding} Finding */

const TERMS_SHOWN = 4;

/**
 * @template {HTMLElement} T
 * @param {string} id
 * @param {{ new (): T }} type
 * @returns {T}
 */
function get(id, type) {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing`);
  return found;
}

const negatives = get("negatives", HTMLTextAreaElement);
const file = get("report", HTMLInputElement);
const brand = get("brand", HTMLInputElement);
const drop = get("drop", HTMLDivElement);
const source = get("source", HTMLParagraphElement);
const output = get("result", HTMLElement);

/** @type {{ bytes: Uint8Array, name: string } | null} null means the demo report */
let upload = null;

/**
 * Text always goes in as text nodes, so a search term can never become markup.
 * @param {string} tag
 * @param {string} className
 * @param {...(Node | string)} children
 */
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** @param {Finding} finding @param {import("../src/analyze.js").MatchedTerm} term @param {(value: number) => string} cash */
function termLine(finding, term, cash) {
  const hit = new Set(splitWords(finding.negative));
  const text = el("span", "");
  term.term.split(/\s+/).forEach((word, i) => {
    if (i > 0) text.append(" ");
    text.append(splitWords(word).some((part) => hit.has(part)) ? el("span", "struck", word) : word);
  });
  const converted = term.conversions > 0;
  return el(
    "li",
    converted ? "converted" : "",
    text,
    el("span", "", converted ? plural(term.conversions, "conversion") : cash(term.cost)),
  );
}

/** @param {Finding} finding @param {import("../src/analyze.js").Baseline} baseline @param {(value: number) => string} cash */
function findingBlock(finding, baseline, cash) {
  const block = el("article", "finding", el("h3", "", finding.negative), el("p", "", explain(finding, baseline, cash)));
  if (finding.conflict && finding.verdict !== "blocks-conversions") {
    block.append(el("p", "careful", `Careful: it would also block "${finding.conflict}", which you target.`));
  }
  const lines = finding.terms.map((term) => termLine(finding, term, cash));
  block.append(el("ul", "terms", ...lines.slice(0, TERMS_SHOWN)));
  if (lines.length > TERMS_SHOWN) {
    const rest = lines.slice(TERMS_SHOWN);
    block.append(
      el("details", "", el("summary", "", `${plural(rest.length, "more search term")}`), el("ul", "terms", ...rest)),
    );
  }
  return block;
}

/** @returns {Node[]} */
function buildResult() {
  const report = parseReport(upload ? decode(upload.bytes) : DEMO_REPORT);
  const result = check(report.rows, parseNegatives(negatives.value), { brand: brand.value.split(",") });
  const { baseline } = result;
  const cash = money(report.currency);

  /** @type {Node[]} */
  const nodes = [];
  if (!upload)
    nodes.push(el("p", "demo-note", "Demo data from a made-up plumbing company. Add your own report to replace it."));
  nodes.push(el("p", "headline", headline(result)));
  const note = hiddenNote(report);
  if (note) nodes.push(el("p", "hidden-note", note));

  for (const verdict of /** @type {(keyof typeof VERDICTS)[]} */ (Object.keys(VERDICTS))) {
    const findings = result.findings.filter((finding) => finding.verdict === verdict);
    if (findings.length === 0) continue;
    const { title, meaning } = VERDICTS[verdict];
    const group = el("section", `group ${verdict}`, el("h2", "", title), el("p", "", meaning));
    if (verdict === "no-match") group.append(el("code", "", findings.map((finding) => finding.negative).join(", ")));
    else group.append(...findings.map((finding) => findingBlock(finding, baseline, cash)));
    nodes.push(group);
  }

  nodes.push(
    el(
      "p",
      "baseline",
      `Judged against ${plural(baseline.terms, "search term")}: ${cash(baseline.cost)}, ${plural(baseline.clicks, "click")}, ` +
        `${plural(baseline.conversions, "conversion")}. A phrase needs ${plural(baseline.clicksToJudge, "click")} without a ` +
        `conversion to count as waste at ${count(baseline.confidence * 100)}% confidence. Unproven is about the numbers only: ` +
        "if the meaning is clearly wrong for you, add it anyway.",
    ),
  );
  return nodes;
}

function render() {
  source.textContent = upload ? `Using ${upload.name}` : "Using the demo report";
  try {
    output.replaceChildren(...buildResult());
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    const box = el("div", "error", error.message);
    if (error.aboutColumns) {
      box.append(
        el(
          "p",
          "help",
          "The page reads English exports. For other languages, use the command line tool with --columns.",
        ),
      );
    }
    output.replaceChildren(box);
  }
}

/** @param {File | undefined} picked */
async function use(picked) {
  if (!picked) return;
  upload = { bytes: new Uint8Array(await picked.arrayBuffer()), name: picked.name };
  render();
}

/** @type {ReturnType<typeof setTimeout> | undefined} */
let timer;
const renderSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(render, 200);
};

negatives.addEventListener("input", renderSoon);
brand.addEventListener("input", renderSoon);
file.addEventListener("change", () => use(file.files?.[0]));
get("inputs", HTMLFormElement).addEventListener("submit", (event) => event.preventDefault());

for (const type of ["dragover", "dragleave", "drop"]) {
  document.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.toggle("over", type === "dragover");
  });
}
document.addEventListener("drop", (event) => use(event.dataTransfer?.files[0]));

negatives.value = DEMO_NEGATIVES;
render();
