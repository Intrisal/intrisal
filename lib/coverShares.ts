import { secFetch, type FormalFiling } from "@/lib/edgar";

export type CoverClass = { member: string; shares: number };
export type CoverCount = { date: string; shares: number; classes: CoverClass[] };

function attribute(tag: string, name: string) {
  return tag.match(new RegExp("\\b" + name + "=[\"']([^\"']+)[\"']", "i"))?.[1];
}

/**
 * Shares outstanding from the cover page of a filing. SEC Company Facts leaves
 * these out for issuers that report each share class separately.
 */
export function coverShareCounts(html: string, cik: number, reportDate: string): CoverCount[] {
  const contexts = new Map<string, { date: string; member: string }>();
  for (const [, tag, body] of html.matchAll(/(<xbrli:context\b[^>]*>)([\s\S]*?)<\/xbrli:context>/gi)) {
    const id = attribute(tag, "id");
    const identifier = body.match(/<xbrli:identifier\b[^>]*>\s*(\d+)\s*<\/xbrli:identifier>/i)?.[1];
    const date = body.match(/<xbrli:instant>(\d{4}-\d{2}-\d{2})<\/xbrli:instant>/i)?.[1];
    if (!id || Number(identifier) !== cik || !date || date < reportDate
      || Date.parse(date) - Date.parse(reportDate) > 60 * 86400000) continue;
    const members = [...body.matchAll(/(<xbrldi:explicitMember\b[^>]*>)([^<]+)<\/xbrldi:explicitMember>/gi)];
    if (members.length > 1 || /typedMember/i.test(body)) continue;
    if (members.length && !/ClassOfStockAxis|ClassesOfShareCapitalAxis/i.test(attribute(members[0][1], "dimension") ?? "")) continue;
    contexts.set(id, { date, member: members[0]?.[2].trim() ?? "" });
  }
  const dates = new Map<string, Map<string, number>>();
  const inline = [...html.matchAll(/(<ix:nonfraction\b[^>]*>)([\s\S]*?)<\/ix:nonfraction>/gi)]
    .filter(([, tag]) => attribute(tag, "name")?.toLowerCase() === "dei:entitycommonstocksharesoutstanding");
  const instance = [...html.matchAll(/(<dei:EntityCommonStockSharesOutstanding\b[^>]*>)([\s\S]*?)<\/dei:EntityCommonStockSharesOutstanding>/gi)];
  for (const [, tag, body] of [...inline, ...instance]) {
    const context = contexts.get(attribute(tag, "contextref") ?? "");
    if (!context || /prefer|treasury|founder/i.test(context.member) || attribute(tag, "sign") === "-") continue;
    const digits = body.replace(/<[^>]*>/g, "").trim().replace(/[\s,]/g, "");
    if (!/^\d+(?:\.\d+)?$/.test(digits)) continue;
    const shares = Number(digits) * 10 ** Number(attribute(tag, "scale") ?? 0);
    if (!Number.isSafeInteger(shares) || shares < 0) continue;
    const members = dates.get(context.date) ?? new Map<string, number>();
    const existing = members.get(context.member);
    members.set(context.member, existing != null && existing !== shares ? NaN : shares);
    dates.set(context.date, members);
  }
  return [...dates].flatMap(([date, members]) => {
    const explicit = members.get("");
    const values = [...members.values()];
    if (explicit == null && values.some((value) => !Number.isFinite(value))) return [];
    const total = explicit ?? values.reduce((sum, value) => sum + value, 0);
    return Number.isSafeInteger(total) && total > 0
      ? [{ date, shares: total, classes: [...members].map(([member, shares]) => ({ member, shares })) }] : [];
  });
}

export async function readCoverShares(cik: number, filing: Pick<FormalFiling, "accession" | "document" | "periodEnd">) {
  if (!filing.periodEnd || !filing.document) return null;
  const url = "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + filing.accession.replaceAll("-", "") + "/" + filing.document;
  const counts = coverShareCounts(await (await secFetch(url)).text(), cik, filing.periodEnd);
  const latest = counts.sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  return latest ? { ...latest, url } : null;
}

/** How many listed shares one share of another class stands for. */
const CLASS_WEIGHTS: Record<string, [member: RegExp, weight: number][]> = {
  "BRK.A": [[/ClassB/, 1 / 1500]],
  "BRK.B": [[/ClassA/, 1500]],
  // https://www.sec.gov/Archives/edgar/data/1403161/000140316126000134/v-20260930.htm
  V: [[/ClassB1/, 1.54], [/ClassB2/, 1.4924], [/ClassB3/, 1.4773], [/ClassC/, 4]],
};
// The utility holds these shares of its own parent, so they are not outstanding to investors.
// https://www.sec.gov/Archives/edgar/data/1004980/
const HELD_BY_SUBSIDIARY: Record<string, number> = { PCG: 477_743_590 };

/** Cover shares expressed in units of the listed security. */
export function listedShares(ticker: string, count: Pick<CoverCount, "shares" | "classes">) {
  const weights = CLASS_WEIGHTS[ticker];
  const total = weights
    ? count.classes.reduce((sum, item) => sum + item.shares * (weights.find(([member]) => member.test(item.member))?.[1] ?? 1), 0)
    : count.shares;
  return total - (HELD_BY_SUBSIDIARY[ticker] ?? 0);
}

export async function readListedShares(
  ticker: string, cik: number, filing: Pick<FormalFiling, "accession" | "document" | "periodEnd" | "form">,
) {
  // Annual reports of foreign issuers count ordinary shares, not the listed security.
  if (!/^10-[KQ]/.test(filing.form)) return null;
  const count = await readCoverShares(cik, filing);
  return count ? {
    sharesOutstandingBillions: listedShares(ticker, count) / 1e9,
    sharesOutstandingAsOf: count.date, sharesOutstandingSource: count.url,
  } : null;
}
