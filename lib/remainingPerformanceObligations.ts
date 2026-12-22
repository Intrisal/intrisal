import { secFetch, type FinancialFiling } from "@/lib/edgar";

export const RPO_CONCEPT = "us-gaap:RevenueRemainingPerformanceObligation";

export function reportedUsdObligations(html: string, period: string) {
  const contexts = new Set<string>();
  const timingContexts = new Set<string>();
  for (const [, id, body] of html.matchAll(/<xbrli:context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/xbrli:context>/gi)) {
    if (body.match(/<xbrli:instant>\s*([^<]+?)\s*<\/xbrli:instant>/i)?.[1] !== period
      || /<xbrldi:explicitMember\b/i.test(body)) continue;
    const dimensions = [...body.matchAll(/<xbrldi:typedMember\b[^>]*\bdimension="([^"]+)"/gi)];
    if (!dimensions.length) contexts.add(id);
    if (dimensions.length === 1 && dimensions[0][1] === "us-gaap:RevenueRemainingPerformanceObligationExpectedTimingOfSatisfactionStartDateAxis") {
      timingContexts.add(id);
    }
  }
  const usdUnits = new Set<string>();
  for (const [, id, body] of html.matchAll(/<xbrli:unit\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/xbrli:unit>/gi)) {
    if (/^\s*<xbrli:measure>\s*iso4217:USD\s*<\/xbrli:measure>\s*$/i.test(body)) usdUnits.add(id);
  }
  const values = new Set<number>();
  const timedValues = new Set<number>();
  for (const match of html.matchAll(/<ix:nonFraction\b[^>]*>/gi)) {
    const tag = match[0];
    const context = tag.match(/\bcontextRef="([^"]+)"/i)?.[1] ?? "";
    if (tag.match(/\bname="([^"]+)"/i)?.[1] !== RPO_CONCEPT
      || (!contexts.has(context) && !timingContexts.has(context))
      || !usdUnits.has(tag.match(/\bunitRef="([^"]+)"/i)?.[1] ?? "")
      || /\bsign="-"/i.test(tag)) continue;
    const text = html.slice(match.index + tag.length, match.index + tag.length + 1000);
    const raw = text.match(/^(?:\s*<[^/][^>]*>)*\s*([\d,.]+)\s*</)?.[1];
    if (!raw) continue;
    const amount = Number(raw.replaceAll(",", "")) * 10 ** Number(tag.match(/\bscale="(-?\d+)"/i)?.[1] ?? 0);
    if (Number.isFinite(amount)) (contexts.has(context) ? values : timedValues).add(amount);
  }
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(period));
  const plain = html.replace(/<[^>]+>/g, "").replace(/&nbsp;|&#160;|&#xA0;/gi, " ").replace(/\s+/g, " ");
  if (values.size === 1) {
    const tagged = [...values][0];
    // Some notes show amounts in thousands while the inline tag uses scale=0.
    // Require the same dated total and the notes' explicit unit declaration.
    const disclosures = plain.matchAll(/As of ([A-Za-z]+ \d+, \d{4}),\s*(?:approximately\s+)?\$\s*([\d,.]+) of remaining performance obligations are expected to be recognized/gi);
    const note = [...disclosures].find(match => match[1].toLowerCase() === date.toLowerCase());
    if (note) {
      const headers = plain.slice(0, note.index).match(/\(In (?:thousands|millions), except share and per share data\)/gi);
      const displayed = Number(note[2].replaceAll(",", ""));
      if (displayed > 0 && displayed === tagged && /^\(in thousands,/i.test(headers?.at(-1) ?? "")) {
        return tagged * 1_000;
      }
    }
    return tagged;
  }
  if (values.size > 1 || timedValues.size !== 1) return null;
  // Some issuers tag the headline total with a timing axis. Confirm it in the note.
  const disclosed = plain.match(/remaining performance obligations(?: and the non-lease elements associated with the lease arrangements)? (?:was|were) \$\s*([\d,.]+) (billion|million) as of ([^.]+)\./i);
  if (!disclosed || disclosed[3] !== date) return null;
  const total = Number(disclosed[1].replaceAll(",", "")) * (disclosed[2].toLowerCase() === "billion" ? 1e9 : 1e6);
  return timedValues.has(total) ? total : null;
}

// Salesforce reports current and total RPO together. Acquisition footnotes
// immediately after this table often use millions instead of billions.
export function reportedObligationTable(html: string, period: string) {
  const plain = html.replace(/<[^>]+>|&nbsp;|&#\d+;/g, " ").replace(/\s+/g, " ");
  const table = plain.match(/remaining (?:performance obligations?|transaction price) consisted of the following \(in billions\)\s*:\s*Current Noncurrent Total As of ([A-Za-z]+ \d+, \d{4})(?:\s*(?:\*|\(\d+\)))? \$\s*([\d.]+) \$\s*([\d.]+) \$\s*([\d.]+)/i);
  if (!table || Date.parse(table[1] + " UTC") !== Date.parse(period)) return null;
  const [current, noncurrent, total] = table.slice(2).map(Number);
  if (!(current > 0 && noncurrent >= 0 && total > 0 && Math.abs(current + noncurrent - total) < 1e-8)) return null;
  return { current, total };
}

export async function readFiledObligations(cik: number, filing: FinancialFiling) {
  if (!/^\d{10}-\d{2}-\d{6}$/.test(filing.accession) || !/^[\w.-]+\.html?$/i.test(filing.document)) return null;
  const url = `https://www.sec.gov/Archives/edgar/data/${filing.cik ?? cik}/${filing.accession.replaceAll("-", "")}/${filing.document}`;
  const html = await (await secFetch(url)).text();
  const table = reportedObligationTable(html, filing.date);
  if (table) return { url, value: table.total, current: table.current };
  const amount = reportedUsdObligations(html, filing.date);
  return amount === null ? null : { url, value: amount / 1e9 };
}
