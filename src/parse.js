// @ts-check
/**
 * Reads a search terms export into plain rows. No dependencies, runs in Node and in the browser.
 */

/**
 * @typedef {object} Row
 * @property {string} term       Search term as exported
 * @property {number} clicks
 * @property {number} cost
 * @property {number} conversions
 * @property {string} status     Added/Excluded column, lower case ("" when the column is missing)
 * @property {string} keyword    Keyword that matched, "" when the column is missing
 */

/**
 * @typedef {object} Report
 * @property {Row[]} rows
 * @property {string} currency   ISO code, "" when unknown
 * @property {{ clicks: number, conversions: number } | null} hidden What Google left out of the report, null when the
 *   report does not say
 * @property {boolean} hasStatus
 * @property {boolean} hasKeyword
 */

/** @typedef {"term" | "clicks" | "cost" | "conversions" | "status" | "keyword" | "currency"} Field */

/** An input problem the user can fix. The message is shown as is, without a stack trace. */
export class InputError extends Error {
  /**
   * @param {string} message
   * @param {{ aboutColumns?: boolean }} [details] aboutColumns: naming the columns by hand could solve it
   */
  constructor(message, { aboutColumns = false } = {}) {
    super(message);
    this.aboutColumns = aboutColumns;
  }
}

/** @type {Record<Field, string[]>} */
const HEADERS = {
  term: ["search term", "search terms", "search query", "search_term", "search_term_view.search_term"],
  clicks: ["clicks", "metrics.clicks"],
  cost: ["cost", "spend", "metrics.cost_micros"],
  conversions: ["conversions", "conv.", "metrics.conversions"],
  status: ["added/excluded", "search_term_view.status"],
  keyword: ["keyword", "search keyword", "segments.keyword.info.text"],
  currency: ["currency code", "currency", "customer.currency_code"],
};

/** @type {Field[]} */
const REQUIRED = ["term", "clicks", "cost", "conversions"];

/**
 * Google Ads offers ".csv" (UTF-8, commas) and "Excel .csv" (UTF-16, tabs). Accept both.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decode(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    throw new InputError("This is an .xlsx file. In Google Ads, choose Download > .csv and try again.");
  }
  let encoding = "utf-8";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = "utf-16le";
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = "utf-16be";
  return new TextDecoder(encoding).decode(bytes);
}

/**
 * RFC 4180 reader: quoted fields, doubled quotes, line breaks inside quotes.
 * @param {string} text
 * @param {string} delimiter
 * @returns {string[][]}
 */
export function readCsv(text, delimiter) {
  /** @type {string[][]} */
  const table = [];
  /** @type {string[]} */
  let record = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      record.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(field);
      table.push(record);
      record = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || record.length > 0) table.push([...record, field]);
  return table;
}

/** @param {string} name */
const normalizeHeader = (name) =>
  name
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase();

/**
 * Finds the header row: exports start with a title and a date range before it.
 * @param {string[][]} table
 * @param {Partial<Record<Field, string>>} custom
 * @returns {{ index: number, columns: Partial<Record<Field, number>>, missing: Field[] }}
 */
function findHeader(table, custom) {
  /** @type {{ index: number, columns: Partial<Record<Field, number>>, missing: Field[] }} */
  let best = { index: -1, columns: {}, missing: REQUIRED };
  for (let index = 0; index < Math.min(table.length, 30); index++) {
    const names = (table[index] ?? []).map(normalizeHeader);
    /** @type {Partial<Record<Field, number>>} */
    const columns = {};
    for (const field of /** @type {Field[]} */ (Object.keys(HEADERS))) {
      const own = custom[field];
      const accepted = own ? [normalizeHeader(own)] : HEADERS[field];
      const at = names.findIndex((name) => accepted.includes(name));
      if (at !== -1) columns[field] = at;
    }
    const missing = REQUIRED.filter((field) => columns[field] === undefined);
    if (missing.length < best.missing.length) best = { index, columns, missing };
    if (missing.length === 0) break;
  }
  return best;
}

/**
 * Works out whether the file writes 1,234.56 or 1.234,56 by looking at every number in it.
 * @param {string[]} values
 * @returns {"." | ","}
 */
export function decimalSeparator(values) {
  let dot = 0;
  let comma = 0;
  for (const raw of values) {
    const value = raw.replace(/[^\d.,]/g, "");
    const lastDot = value.lastIndexOf(".");
    const lastComma = value.lastIndexOf(",");
    if (lastDot !== -1 && lastComma !== -1) lastDot > lastComma ? dot++ : comma++;
    else if (lastDot !== -1) {
      if (value.indexOf(".") !== lastDot) comma++;
      else if (value.length - lastDot !== 4 || value.startsWith("0")) dot++;
    } else if (lastComma !== -1) {
      if (value.indexOf(",") !== lastComma) dot++;
      else if (value.length - lastComma !== 4 || value.startsWith("0")) comma++;
    }
  }
  return comma > dot ? "," : ".";
}

/**
 * @param {string} raw
 * @param {"." | ","} decimal
 * @returns {number} NaN when the value is not a number
 */
export function toNumber(raw, decimal) {
  const value = raw.trim();
  if (value === "" || /^[-–—]+$/.test(value)) return 0;
  const digits = value.replace(decimal === "." ? /,/g : /\./g, "").replace(decimal, ".");
  const cleaned = digits.replace(/[^\d.-]/g, "");
  return cleaned === "" ? NaN : Number(cleaned);
}

/** Google adds up the searches it does not list under this name. @param {string} term */
const isHidden = (term) => /^(total\s*:\s*)?other search terms$/i.test(term);

/** Summary lines at the bottom of an export are not search terms. @param {string} term */
const isSummary = (term) => /^total\s*:/i.test(term) || isHidden(term);

/**
 * @param {string} text
 * @param {Partial<Record<Field, string>>} [custom] column names, for exports that are not in English
 * @returns {Report}
 */
export function parseReport(text, custom = {}) {
  if (text.trim() === "") throw new InputError("The file is empty.");

  const candidates = [",", "\t", ";"].map((delimiter) => {
    const table = readCsv(text, delimiter);
    return { table, header: findHeader(table, custom) };
  });
  candidates.sort((a, b) => a.header.missing.length - b.header.missing.length);
  const { table, header } = /** @type {typeof candidates[number]} */ (candidates[0]);

  if (header.missing.length === REQUIRED.length) {
    throw new InputError(
      "No search terms table found. In Google Ads, go to Insights and reports > Search terms > Download > .csv.",
      { aboutColumns: true },
    );
  }
  if (header.missing.length > 0) {
    throw new InputError(
      `Missing column${header.missing.length > 1 ? "s" : ""}: ${header.missing.join(", ")}. ` +
        "Add what is missing in Google Ads (Columns > Modify columns) and export again.",
      { aboutColumns: true },
    );
  }

  const { columns } = header;
  /** @param {string[]} record @param {Field} field */
  const cell = (record, field) => {
    const at = columns[field];
    return at === undefined ? "" : (record[at] ?? "").trim();
  };

  const body = table.slice(header.index + 1).filter((record) => cell(record, "term") !== "");
  const records = body.filter((record) => !isSummary(cell(record, "term")));
  if (records.length === 0) throw new InputError("The report has a header but no search terms in it.");

  const decimal = decimalSeparator(
    records.flatMap((record) => [cell(record, "clicks"), cell(record, "cost"), cell(record, "conversions")]),
  );
  const inMicros = normalizeHeader(table[header.index]?.[columns.cost ?? -1] ?? "").endsWith("cost_micros");

  const rows = records.map((record) => {
    /** @param {"clicks" | "cost" | "conversions"} field */
    const number = (field) => {
      const value = toNumber(cell(record, field), decimal);
      if (Number.isFinite(value) && value >= 0) return value;
      throw new InputError(
        `Can't read "${cell(record, field)}" as ${field} for the search term "${cell(record, "term")}".`,
      );
    };
    return {
      term: cell(record, "term"),
      clicks: number("clicks"),
      cost: number("cost") / (inMicros ? 1e6 : 1),
      conversions: number("conversions"),
      status: cell(record, "status").toLowerCase(),
      keyword: cell(record, "keyword"),
    };
  });

  const currencies = new Set(
    records.map((record) => cell(record, "currency")).filter((code) => /^[A-Z]{3}$/.test(code)),
  );
  if (currencies.size > 1) {
    throw new InputError(`The report mixes currencies (${[...currencies].join(", ")}). Export one account at a time.`);
  }

  const currency = [...currencies][0] ?? "";

  // Manager accounts repeat the line for every currency, mostly with zeros.
  const hiddenLines = body
    .filter((record) => isHidden(cell(record, "term")))
    .filter((record) => currency === "" || ["", currency].includes(cell(record, "currency")))
    .map((record) => ({
      clicks: toNumber(cell(record, "clicks"), decimal),
      conversions: toNumber(cell(record, "conversions"), decimal),
    }));
  const hidden = hiddenLines.reduce(
    (total, line) => ({ clicks: total.clicks + line.clicks, conversions: total.conversions + line.conversions }),
    { clicks: 0, conversions: 0 },
  );
  const isKnown = hiddenLines.length > 0 && Number.isFinite(hidden.clicks) && Number.isFinite(hidden.conversions);

  return {
    rows,
    currency,
    hidden: isKnown ? hidden : null,
    hasStatus: columns.status !== undefined,
    hasKeyword: columns.keyword !== undefined,
  };
}
