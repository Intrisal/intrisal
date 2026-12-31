import { Parser } from "saxen";

export type Position = [cusip: string, issuer: string, usd: number];
export const maxPositions = 1000;
export type Snapshot = {
  cik: string;
  periodEnd: string;
  filedAt: string;
  accessions: string[];
  positions: Position[];
};
type Filing = Omit<Snapshot, "positions" | "accessions"> & {
  accession: string;
  form: string;
};

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function date(value: string) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function validPeriod(period: string, filed: string, today: string) {
  return date(period) && /-(03-31|06-30|09-30|12-31)$/.test(period)
    && date(filed) && period < filed && filed <= today;
}

export function recentPeriod(period: string, today: string) {
  // Match the Invest peer comparison window: a quarter, the filing lag and a short buffer.
  return Date.parse(today) - Date.parse(period) <= 150 * 86_400_000;
}

export function filingUrl(cik: string, accession: string) {
  check(/^\d{10}$/.test(cik) && Number(cik) > 0 && /^\d{10}-\d\d-\d{6}$/.test(accession), "Invalid SEC identifier");
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-", "")}/${accession}`;
}

/** Use the reporting period, not filing date: late amendments often refer to older quarters. */
export function latestFilings(cik: string, data: {
  cik: string;
  filings: { recent: Record<string, string[]> };
}, today: string, targetPeriod?: string): Filing[] {
  check(data.cik === cik && /^\d{10}$/.test(cik), "Wrong submissions CIK");
  const recent = data.filings.recent;
  const reports: Filing[] = [];
  for (const [i, form] of recent.form.entries()) {
    if (!/^13F-(HR|NT)(\/A)?$/.test(form)) continue;
    const filedAt = recent.filingDate[i];
    check(date(filedAt), "Invalid filing date");
    const periodEnd = recent.reportDate[i];
    if (targetPeriod ? periodEnd !== targetPeriod : !recentPeriod(filedAt, today)) continue;
    check(validPeriod(periodEnd, filedAt, today), "Invalid 13F reporting period");
    const accession = recent.accessionNumber[i];
    filingUrl(cik, accession);
    reports.push({ cik, form, periodEnd, filedAt, accession });
  }
  const period = reports.map(r => r.periodEnd).sort().at(-1);
  check(period && (targetPeriod || recentPeriod(period, today)), "No recent 13F reporting period");
  const latest = reports.filter(r => r.periodEnd === period);
  check(latest.length <= 8 && new Set(latest.map(r => r.accession)).size === latest.length,
    "Unexpected 13F accession chain");
  check(latest.filter(r => r.form === "13F-HR").length === 1 && latest.every(r => r.form.startsWith("13F-HR")),
    "Missing or ambiguous holdings report");
  // EDGAR recent filings are newest first, including multiple amendments on one day.
  return latest.reverse().sort((a, b) => a.filedAt.localeCompare(b.filedAt));
}

function integer(text: string | undefined, scale = 1) {
  const n = Number(text) * scale;
  check(text && /^\d+$/.test(text) && Number.isSafeInteger(n), "Invalid 13F integer");
  return n;
}

// Only collect known leaf paths. Other included managers also have CIKs and names.
const coverFields = new Set([
  "headerData/submissionType", "headerData/filerInfo/liveTestFlag", "headerData/filerInfo/filer/credentials/cik",
  "headerData/filerInfo/periodOfReport", "formData/coverPage/reportCalendarOrQuarter",
  "formData/coverPage/isAmendment", "formData/coverPage/amendmentNo",
  "formData/coverPage/amendmentInfo/amendmentType", "formData/coverPage/filingManager/name",
  "formData/summaryPage/tableEntryTotal", "formData/summaryPage/tableValueTotal",
]);
const rowFields = new Set(["nameOfIssuer", "titleOfClass", "cusip", "value", "putCall",
  "shrsOrPrnAmt/sshPrnamtType", "shrsOrPrnAmt/sshPrnamt"]);

function parseXml(xml: string, root: string, consume: (row: Record<string, string>) => void) {
  const table = root === "informationTable";
  const parser = new Parser();
  const path: string[] = [];
  let row: Record<string, string> = {};
  let text = "";
  let seen = false;
  const invalid = () => { throw new Error("Invalid 13F XML"); };
  parser.on("error", invalid);
  parser.on("warn", invalid);
  parser.on("attention", invalid);
  parser.on("openTag", name => {
    path.push(name.split(":").at(-1)!);
    if (path.length === 1) {
      check(!seen && path[0] === root, "Unexpected 13F root");
      seen = true;
    }
    if (table && path.length === 2) check(path[1] === "infoTable", "Unexpected holdings row");
    check(path.length <= 32, "Excessive XML nesting");
    text = "";
  });
  parser.on("text", (value, decode) => { text += decode(value); });
  parser.on("cdata", value => { text += value; });
  parser.on("closeTag", () => {
    const key = path.slice(table ? 2 : 1).join("/");
    if ((table ? rowFields : coverFields).has(key)) {
      check(!Object.hasOwn(row, key), "Duplicate 13F field");
      row[key] = text.trim().replace(/\s+/g, " ");
    }
    if (path.length === (table ? 2 : 1)) {
      consume(row);
      row = {};
    }
    path.pop();
    text = "";
  });
  parser.parse(xml.trim());
  check(seen && !path.length, "Incomplete 13F XML");
}

export function parseReport(filing: Filing, submission: string, allowedDifference = 0) {
  const { form, accession, periodEnd, filedAt, cik } = filing;
  const [year, month, day] = periodEnd.split("-");
  const period = `${month}-${day}-${year}`;
  check(submission.includes(`<SEC-DOCUMENT>${accession}.txt`) &&
    submission.match(/FILED AS OF DATE:\s*(\d{8})/)?.[1] === filedAt.replaceAll("-", ""), "Wrong SEC document");
  const xml = [...submission.matchAll(/<XML>([\s\S]*?)<\/XML>/gi)].map(m => m[1]);
  check(xml.length === 2, "Expected 13F cover and information table");
  let cover: Record<string, string> = {};
  parseXml(xml[0], "edgarSubmission", fields => { cover = fields; });
  check(cover["headerData/filerInfo/filer/credentials/cik"]?.padStart(10, "0") === cik &&
    cover["headerData/filerInfo/liveTestFlag"] === "LIVE" && cover["headerData/submissionType"] === form &&
    cover["headerData/filerInfo/periodOfReport"] === period &&
    cover["formData/coverPage/reportCalendarOrQuarter"] === period &&
    cover["formData/coverPage/filingManager/name"], "13F cover mismatch");
  const amended = form === "13F-HR/A";
  const amendment = cover["formData/coverPage/amendmentInfo/amendmentType"];
  const flag = cover["formData/coverPage/isAmendment"];
  check(amended ? /^(true|1)$/.test(flag) && ["RESTATEMENT", "NEW HOLDINGS"].includes(amendment)
    : /^(false|0)$/.test(flag ?? "false") && !amendment, "Invalid 13F amendment");
  const number = amended ? integer(cover["formData/coverPage/amendmentNo"]) : 0;
  // EDGAR switched to nearest dollars for filings submitted from Jan 3, 2023.
  const scale = filedAt < "2023-01-03" ? 1000 : 1;
  let rows = 0;
  let total = 0;
  const positions = new Map<string, Position>();
  const quantities = new Map<string, number>();
  parseXml(xml[1], "informationTable", row => {
    const usd = integer(row.value, scale);
    total += usd;
    rows++;
    const unit = row["shrsOrPrnAmt/sshPrnamtType"]?.toUpperCase();
    const cusip = row.cusip?.toUpperCase();
    const issuer = row.nameOfIssuer;
    const title = row.titleOfClass;
    check((unit === "SH" || unit === "PRN") && issuer && issuer.length <= 200 && title &&
      /^[A-Z0-9*@#]{9}$/.test(cusip), "Invalid 13F security");
    if (row.putCall || unit !== "SH" || !usd ||
      /\b(WTS?|WRTS?|WARRANTS?|RIGHTS?|RTS?|NOTES?|DEBENTURES?|BONDS?|CALL|PUT)\b/i.test(title)) return;
    const quantity = integer(row["shrsOrPrnAmt/sshPrnamt"]);
    // ARK's June 2026 table includes a $344 SPY row with zero reported shares.
    if (accession === "0001104659-26-096910" && cusip === "78462F103" && !quantity && usd === 344) return;
    check(quantity > 0, "Missing share quantity");
    quantities.set(cusip, (quantities.get(cusip) ?? 0) + quantity);
    const current = positions.get(cusip);
    if (current) current[2] += usd;
    else positions.set(cusip, [cusip, issuer, usd]);
  });
  check(rows === integer(cover["formData/summaryPage/tableEntryTotal"]) &&
    total - integer(cover["formData/summaryPage/tableValueTotal"], scale) === allowedDifference, "13F totals do not reconcile");
  return { amendment, number, positions, quantities };
}

export async function loadSnapshot(read: (url: string) => Promise<string>, cik: string, previous: string[] = [],
  today = new Date().toISOString().slice(0, 10)): Promise<Snapshot | null> {
  check(/^\d{10}$/.test(cik), "Invalid CIK");
  const data = JSON.parse(await read(`https://data.sec.gov/submissions/CIK${cik}.json`));
  const filings = latestFilings(cik, data, today);
  const accessions = filings.map(f => f.accession);
  if (accessions.join() === previous.join()) return null;
  let positions = new Map<string, Position>();
  for (const [i, filing] of filings.entries()) {
    const report = parseReport(filing, await read(filingUrl(cik, filing.accession) + ".txt"));
    check(report.number === i && (i === 0) === (filing.form === "13F-HR"), "Incomplete amendment sequence");
    if (report.amendment !== "NEW HOLDINGS") positions = report.positions;
    else for (const [id, row] of report.positions) {
      check(!positions.has(id), "Ambiguous overlapping amendment");
      positions.set(id, row);
    }
  }
  const { filedAt, periodEnd } = filings.at(-1)!;
  check(positions.size && positions.size <= maxPositions, "No eligible shares or manager exceeds compact catalog limit");
  return { cik, periodEnd, filedAt, accessions, positions: [...positions.values()].sort((a, b) => b[2] - a[2]) };
}
