import type { EdgarFundamentals, ReportingCurrency } from "./edgar";

export const foreignIssuers = {
  ASML: [937966, "USD"], TSM: [1046179, "TWD"], PDD: [1737806, "CNY"],
  NVS: [1114448, "USD"], SHEL: [1306965, "USD"], NOK: [924613, "EUR"],
  SKHY: [2120882, "KRW"], "T.TO": [868675, "CAD"],
  RY: [1000275, "CAD"], BMO: [927971, "CAD"], BNS: [9631, "CAD"],
  CM: [1045520, "CAD"], TD: [947263, "CAD"],
} as const satisfies Record<string, readonly [number, ReportingCurrency]>;
export type ForeignTicker = keyof typeof foreignIssuers;
export function isForeignIssuer(ticker: string): ticker is ForeignTicker {
  return Object.hasOwn(foreignIssuers, ticker);
}
export const isBank = (ticker: string) => ["RY", "TD", "BNS", "BMO", "CM"].includes(ticker);

export type Quarter = {
  revenue: number; dilutedEps: number; operatingIncome?: number; pretax?: number; tax?: number;
  freeCashFlow?: number; balance?: EdgarFundamentals["balances"][string];
};

export function nextQuarter(end: string) {
  const date = new Date(end);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 4, 0)).toISOString().slice(0, 10);
}

function plain(html: string) {
  return html.replace(/<[^>]*>/g, "").replace(/&#(?:819[2-9]|820[0-2]);|&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&#(?:8211|8212|8722);|&[mn]dash;|&minus;|[–−]/gi, "-")
    .replace(/&#(?:39|8217);|&apos;|’/gi, "'").replace(/&#47;/g, "/").replace(/&#36;/g, "$")
    .replace(/&#8203;|\u200b/gi, "").replace(/\s+/g, " ").trim();
}

function numeric(cell = "") {
  const s = cell.replace(/[$,\s]/g, "").replace(/^\(([\d.]+)\)$/, "-$1");
  return /^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
}

// Only read explicitly dated, issuer-specific financial tables. Ignore embedded
// graphics, PDF attachments and unrelated exhibits in the full SEC submission.
function rowsOf(raw: string) {
  const html = raw.replace(/<DOCUMENT>\s*<TYPE>(?:GRAPHIC|PDF|ZIP)[\s\S]*?<\/DOCUMENT>/gi, "");
  const rows: string[][] = [];
  for (const [, body] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const [, value] of body.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
      const cell = plain(value);
      if (cell === ")" && cells.at(-1)?.startsWith("(")) cells[cells.length - 1] += ")";
      else if (cell && cell !== "$" && cell !== "W") cells.push(cell);
    }
    if (cells.length) rows.push(cells);
  }
  return rows;
}

function reader(rows: string[][]) {
  return (label: RegExp, column = 1) => numeric(rows.find(row => label.test(row[0]))?.[column]);
}

const matches = (a: number, b: number, tolerance = 1) => Math.abs(a - b) <= tolerance;
function validate(q: Quarter): Quarter | null {
  if (!(q.revenue > 0) || !Number.isFinite(q.dilutedEps) ||
      Object.values(q).some(value => typeof value === "number" && !Number.isFinite(value))) return null;
  return q;
}

function parseTd(raw: string, date: string, year: string) {
  const text = plain(raw.replace(/<[^>]+>/g, " "));
  const start = text.search(/TABLE 2: OPERATING RESULTS - Reported/i);
  if (start < 0) return null;
  const block = text.slice(start, start + 1750);
  if (!block.includes("millions of Canadian dollars") ||
    !block.includes("months ended") || !block.match(/months ended.{0,70}?(January|April|July|October) \d+/i)?.[0].endsWith(date)
    || block.match(/20\d\d/)?.[0] !== year) return null;
  const revenue = numeric(block.match(/Total revenue ([\d,]+)/i)?.[1]) / 1000;
  const pretax = numeric(block.match(/Income before income taxes(?: and share of net income from investment in Schwab)? ([\d,]+)/i)?.[1]);
  const tax = numeric(block.match(/Provision for (?:\(recovery of\) )?income taxes ([\d,]+)/i)?.[1]);
  const net = numeric(block.match(/Net income - reported ([\d,]+)/i)?.[1]);
  const dilutedEps = numeric(text.match(/Diluted earnings per share - reported \$ ([\d.]+)/i)?.[1]);
  return matches(pretax - tax, net) ? validate({ revenue, pretax: pretax / 1000, tax: tax / 1000, dilutedEps }) : null;
}

export function parseQuarter(ticker: ForeignTicker, raw: string, end: string): Quarter | null {
  const date = new Date(end);
  const year = end.slice(0, 4), short = year.slice(2);
  const month = date.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const day = date.getUTCDate(), label = month + " " + day;
  const q = Math.floor(date.getUTCMonth() / 3) + 1;
  const quarter = "Q" + q + " " + year;
  if (ticker === "TD") return parseTd(raw, label, year);
  const rows = rowsOf(raw);
  const find = (pattern: string) => rows.findIndex(row => row.join("|").toLowerCase().startsWith(pattern.toLowerCase()));
  if (isBank(ticker)) {
    const i = ticker === "BMO" ? rows.findIndex(r => /Canadian \$ in millions/i.test(r[0]) && r[1] === "Q" + q + "-" + year)
      : rows.findIndex((r, i) => /three\s*months ended/i.test(rows[i-1]?.[0]) &&
        r[1]?.replace(/[. ]/g, "") === (ticker === "CM" ? year + month.slice(0, 3) + day : month + day + year));
    if (i < 0) return null;
    const get = reader(rows.slice(i, i + 65));
    const revenue = get(ticker === "BMO" ? /^Revenue$/i : /^Total revenue$/i);
    const net = get(/^Net income$/i);
    const pretax = ["BNS", "BMO"].includes(ticker) ? net + get(/^(?:Income tax expense|Provision for income taxes)$/i) : get(/^Income before income taxes$/i);
    const tax = ticker === "RY" ? pretax - net : get(/^(?:Income tax expense|Income taxes|Provision for income taxes)$/i);
    const dilutedEps = get(ticker === "RY" ? /^- diluted$/i : ticker === "CM" ? /^- reported diluted earnings$/i : /^Diluted earnings per share(?: \(\$\))?$/i);
    return matches(pretax - tax, net) ? validate({ revenue: revenue/1000, pretax: pretax/1000, tax: tax/1000, dilutedEps }) : null;
  }
  if (ticker === "PDD") {
    const i = find("For the three months ended " + label);
    if (i < 0 || rows[i+1]?.[1] !== year || rows[i+2]?.slice(0,3).join() !== "RMB,RMB,US$") return null;
    const unit = plain(raw.slice(0, raw.indexOf("</DOCUMENT>", raw.search(/<TYPE>EX-99/i)))).match(/amounts in (thousands|millions) of RMB/i)?.[1];
    if (!unit) return null;
    const scale = unit.toLowerCase() === "millions" ? 1000 : 1e6;
    const get = reader(rows.slice(i, i + 20));
    const ads = find("Earnings per ADS (4 ordinary shares equals 1 ADS)");
    if (ads < i || ads > i + 60) return null;
    const dilutedEps = reader(rows.slice(ads, ads + 4))(/^-\s*Diluted$/i, 2);
    const pretax = get(/^Profit before income tax and share/i, 2), tax = -get(/^Income tax expenses$/i, 2);
    if (!matches(pretax - tax + get(/^Share of results of equity investees/i, 2), get(/^Net income$/i, 2), 2)) return null;
    return validate({ revenue: get(/^Revenues$/i, 2)/scale, operatingIncome: get(/^Operating profit$/i, 2)/scale,
      dilutedEps, pretax: pretax/scale, tax: tax/scale });
  }
  if (ticker === "NVS") {
    const i = find("(USD millions unless indicated otherwise)|Note|" + quarter);
    const k = find(quarter + "|Q" + q + " " + (Number(year)-1));
    if (i < 0 || k < 0) return null;
    const get = reader(rows.slice(i, i+30));
    const pretax = get(/^Income before taxes$/i), tax = -get(/^Income taxes$/i);
    if (!matches(pretax - tax, get(/^Net income$/i))) return null;
    return validate({ revenue: get(/^Net sales to third parties$/i, 2)/1000, operatingIncome: get(/^Operating income$/i)/1000,
      pretax: pretax/1000, tax: tax/1000, dilutedEps: get(/^Diluted earnings per share \(USD\)/i),
      freeCashFlow: reader(rows.slice(k, k+18))(/^Free cash flow$/i)/1000 });
  }
  if (ticker === "SHEL") {
    const i = rows.findIndex((r, i) => r[0] === quarter && /^Revenue\d?$/.test(rows[i+1]?.[3]));
    const first = find(quarter + "|");
    if (i < 0 || first < 0 || !rows.slice(i-4,i).some(r => r.includes("$ million"))) return null;
    const get = (pattern: RegExp, offset = i) => numeric(rows.slice(offset, offset+35).find(r => pattern.test(r[3]) || pattern.test(r[4]))?.[0]);
    const pretax = get(/^Income\/\(loss\) before taxation/), tax = get(/^Taxation charge/);
    if (!matches(pretax - tax, get(/^Income\/\(loss\) for the period/))) return null;
    return validate({ revenue: get(/^Revenue\d?$/)/1000, dilutedEps: get(/^Diluted earnings per share/),
      pretax: pretax/1000, tax: tax/1000, freeCashFlow: (get(/^Cash flow from operating activities/, first) - get(/^Cash capital expenditure/, first))/1000 });
  }
  if (ticker === "NOK") {
    const i = find("EUR million (except for EPS in EUR)|Q" + q + "'" + short);
    if (i < 0 || rows[i+1]?.[0] !== "Reported results") return null;
    const get = reader(rows.slice(i, i+13));
    return validate({ revenue: get(/^Net sales$/)/1000, operatingIncome: get(/^Operating (?:profit|\(loss\)\/profit|profit\/\(loss\))$/)/1000, dilutedEps: get(/^EPS .*diluted$/i) });
  }
  if (ticker === "SKHY" || ticker === "T.TO") {
    const sk = ticker === "SKHY";
    const i = sk ? find("(In millions of Korean won, except per share information)|Period Ended " + label)
      : find("Periods ended " + label + " (millions except per share amounts)|Note|" + year);
    if (i < 0 || (sk ? rows[i+1]?.[0] !== year || !/^three\s*months$/i.test(rows[i+2]?.[1]) : rows[i-1]?.[0] !== "Three months")) return null;
    const get = reader(rows.slice(i, i+55));
    const pretax = get(/^(?:profit|income(?: \(loss\))?) before income tax/i), tax = get(/^income tax(?:es| expense)$/i, 2);
    if (!matches(pretax - tax, get(/^(?:profit for the period|net income(?: \(loss\))?)$/i))) return null;
    return validate({ revenue: get(sk ? /^Revenue$/ : /^Operating revenues and other income$/, sk ? 2 : 1)/1000,
      operatingIncome: get(/^Operating (?:profit|income)/i)/1000, pretax: pretax/1000, tax: tax/1000,
      dilutedEps: sk ? get(/^Diluted earnings per share\s*\(in Korean won\)/i) / 10 : get(/^Diluted$/i) });
  }
  return null;
}



// TSMC reports quarterly P&L alongside year-to-date cash flows in NT$ thousands.
// Q4 needs the prior 9M report and the earnings release's discrete diluted EPS.
export function parseTsm(raw: string, end: string, previous?: string, release?: string): Quarter | null {
  const year = end.slice(0, 4);
  const q = Number(end.slice(5, 7))/3;
  const dates = ["", "March 31", "June 30", "September 30", "December 31"];
  function statement(html: string, index: number) {
    const rows = rowsOf(html);
    const label = dates[index];
    const i = rows.findIndex(r => /^NET REVENUE \(Notes?/i.test(r[0]));
    if (!label || i < 3 || rows[i-2][0] !== year ||
      (index !== 4 && !rows[i-3][0].endsWith("Three Months Ended " + label)) ||
      !rows.some(r => r[0] === label + ", " + year) || !/in thousands of new taiwan dollars/i.test(plain(html))) return null;
    const get = reader(rows.slice(i, i+65));
    const all = reader(rows);
    const flow = all(/^Net cash generated by operating activities$/i) + all(/^Property, plant and equipment$/i);
    // Each amount is followed by a percentage column. YTD is the
    // third amount, after the two standalone quarter comparisons.
    const column = index === 2 || index === 3 ? 5 : 1;
    if (column === 5 && (rows[i-2][2] !== year || !/^(?:For the )?(Six|Nine) Months Ended/i.test(rows[i-3][1]))) return null;
    const income = (col: number) => [
      get(/^NET REVENUE \(/i, col), get(/^INCOME FROM OPERATIONS/i, col), get(/^INCOME BEFORE INCOME TAX$/i, col),
      get(/^INCOME TAX EXPENSE/i, col), get(/^NET INCOME$/i, col),
    ];
    return { all, flow, amounts: income(1), cumulative: income(column), eps: get(/^Diluted earnings per share$/i) };
  }
  const current = statement(raw, q);
  const prior = q > 1 && previous ? statement(previous, q-1) : null;
  if (!current || (q > 1 && !prior)) return null;
  const { all } = current;
  const [revenue, operatingIncome, pretax, tax, net] = current.amounts.map((amount, i) =>
    (q === 4 ? amount - prior!.cumulative[i] : amount) / 1e6);
  if (!matches(pretax-tax, net, 0.000002)) return null;
  let dilutedEps = current.eps;
  if (q === 4) {
    const rows = rowsOf(release ?? "");
    const i = rows.findIndex(r => r[0].startsWith("4Q" + year.slice(2) + "Amount"));
    if (i < 0 || !matches(numeric(rows[i+1]?.[1]), revenue * 1000, 2)) return null;
    dilutedEps = numeric(rows.slice(i,i+10).find(r => r[0] === "EPS (NT$)")?.[1]?.replace(/[a-z]$/i, ""));
  }
  const shares = all(new RegExp("^BALANCE, " + dates[q] + ", " + year + "$", "i")) / 5e6;
  const cash = all(/^Cash and cash equivalents \(Note/i) / 1e6;
  const sti = (all(/^Financial assets at fair value through profit or loss \(/i) +
    all(/^Financial assets at fair value through other comprehensive income \(/i) + all(/^Financial assets at amortized cost \(/i))/1e6;
  const debt = (all(/^Long-term liabilities - current portion/i) + all(/^Bonds payable \(/i) + all(/^Long-term bank loans \(/i))/1e6;
  if (!(shares > 0 && cash > 0 && sti >= 0 && debt >= 0)) return null;
  return validate({ revenue, operatingIncome, pretax, tax, dilutedEps, freeCashFlow: (current.flow - (prior?.flow ?? 0))/1e6,
    balance: { shares, cash, sti, debt, debtStatus: "reported" } });
}
