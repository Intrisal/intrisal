import type { CompanyFacts, FactPoint } from "@/lib/edgar";

type Filing = { cik: number; accession: string; periodEnd: string; filed: string; form: string };

// Consolidated top-line concepts verified against each issuer's annual statement.
export const ANNUAL_REVENUE_TAGS: Readonly<Partial<Record<number, string>>> = {
  311337: "su:TotalRevenuesAndOtherIncome",
  879764: "tot:RevenueFromContractsWithCustomersExcludingExciseTax",
  1002242: "e:RevenueAndOtherIncome",
};

function attribute(tag: string, name: string) {
  return tag.match(new RegExp("\\s" + name + "\\s*=\\s*([\"'])(.*?)\\1", "i"))?.[2];
}

function element(body: string, name: string) {
  return body.match(new RegExp("<(?:[\\w.-]+:)?" + name + "\\b[^>]*>\\s*([^<]+)\\s*</", "i"))?.[1]?.trim();
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function unitMeasure(value: string) {
  return value.match(/^iso4217:([A-Z]{3})$/)?.[1] ?? (/^(?:xbrli:)?shares$/.test(value) ? "shares"
    : /^(?:xbrli:)?pure$/.test(value) ? "pure" : null);
}

export type SegmentFact = { product?: boolean; concept: string; member: string; unit: string; start: string; end: string; val: number };

export function mergeInlineFilingFacts(facts: CompanyFacts, html: string, filing: Filing, segments?: SegmentFact[], epsShareClass?: string) {
  const contexts = new Map<string, { start?: string; end: string; apaRevenue: boolean; member?: string; product?: boolean; epsClass?: boolean }>();
  for (const [, opening, body] of html.matchAll(/(<xbrli:context\b[^>]*>)([\s\S]*?)<\/xbrli:context>/gi)) {
    const id = attribute(opening, "id");
    const issuer = element(body, "identifier");
    if (!id || Number(issuer) !== filing.cik) continue;
    const segment = body.match(/<xbrli:segment\b[^>]*>([\s\S]*?)<\/xbrli:segment>/i)?.[1];
    const shareClass = segment?.match(/^\s*<xbrldi:explicitMember\s+dimension=["']us-gaap:StatementClassOfStockAxis["']>\s*([^<]+?)\s*<\/xbrldi:explicitMember>\s*$/i)?.[1];
    const epsClass = Boolean(epsShareClass && shareClass === epsShareClass);
    // APA uses its OilAndGasMember context for the total on the consolidated income statement.
    const apaRevenue = filing.cik === 1841666 && !!segment &&
      /^\s*<xbrldi:explicitMember\s+dimension="srt:ProductOrServiceAxis">us-gaap:OilAndGasMember<\/xbrldi:explicitMember>\s*$/i.test(segment);
    const dimension = segments && segment?.replace(/<xbrldi:explicitMember dimension="srt:ConsolidationItemsAxis">us-gaap:OperatingSegmentsMember<\/xbrldi:explicitMember>/i, "")
      .match(/^\s*<xbrldi:explicitMember\s+dimension=["'](us-gaap:StatementBusinessSegmentsAxis|ifrs-full:SegmentsAxis|srt:ProductOrServiceAxis)["']>\s*([\w.:-]+Member)\s*<\/xbrldi:explicitMember>\s*$/i);
    const member = dimension?.[2];
    const product = dimension?.[1] === "srt:ProductOrServiceAxis";
    if (/<(?:[\w.-]+:)?scenario\b/i.test(body) || (/<(?:[\w.-]+:)?segment\b/i.test(body) && !apaRevenue && !member && !epsClass)) continue;
    const start = element(body, "startDate");
    const end = element(body, "endDate") ?? element(body, "instant");
    if (!end || !datePattern.test(end) || end > filing.periodEnd || (start && (!datePattern.test(start) || start >= end))) continue;
    contexts.set(id, { start, end, apaRevenue, member, product, epsClass });
  }
  const units = new Map<string, string>();
  for (const [, opening, body] of html.matchAll(/(<xbrli:unit\b[^>]*>)([\s\S]*?)<\/xbrli:unit>/gi)) {
    const id = attribute(opening, "id");
    const measures = [...body.matchAll(/<xbrli:measure\b[^>]*>\s*([^<]+)\s*<\/xbrli:measure>/gi)]
      .map(match => unitMeasure(match[1].trim()));
    const [numerator, denominator] = measures;
    if (id && numerator && (measures.length === 1 || (measures.length === 2 && denominator === "shares"))) {
      units.set(id, denominator ? numerator + "/shares" : numerator);
    }
  }
  const candidates = new Map<string, { taxonomy: string; concept: string; unit: string; point: FactPoint; conflict: boolean; epsClass?: boolean }>();
  const customRevenueTag = /^(?:10-K|20-F|40-F)(?:\/A)?$/.test(filing.form)
    ? ANNUAL_REVENUE_TAGS[filing.cik] : undefined;
  for (const match of html.matchAll(/<ix:nonFraction\b[^>]*>/gi)) {
    const opening = match[0];
    const context = contexts.get(attribute(opening, "contextRef") ?? "");
    const unit = units.get(attribute(opening, "unitRef") ?? "");
    const name = attribute(opening, "name") ?? "";
    const [taxonomy, concept] = name.split(":");
    if (!context || !unit || !concept || (name !== customRevenueTag && !["us-gaap", "ifrs-full", "dei"].includes(taxonomy))
      || attribute(opening, "xsi:nil") === "true") continue;
    if (context.epsClass && !/^(?:EarningsPerShareDiluted|EarningsPerShareBasicAndDiluted|NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted|WeightedAverageNumberOfDilutedSharesOutstanding)$/.test(concept)) continue;
    if (context.apaRevenue) {
      if (taxonomy !== "us-gaap" || concept !== "Revenues") continue;
      const rowStart = html.lastIndexOf("<tr", match.index);
      const label = rowStart >= 0 ? html.slice(rowStart, match.index)
        .match(/<td\b[^>]*>([\s\S]*?)<\/td>/i)?.[1]?.replace(/<[^>]*>/g, "").trim() : null;
      if (label !== "Total revenues") continue;
    }
    const format = attribute(opening, "format")?.split(":").at(-1);
    const content = html.slice(match.index + opening.length, match.index + opening.length + 400)
      .match(/^(?:\s*<[^/][^>]*>)*\s*([^<]+)</)?.[1]?.trim();
    if (!content) continue;
    const normalized = content.replace(/&nbsp;|&#160;|\s/g, "").replaceAll(",", "");
    const numeric = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
    const isNumeric = format === undefined ? numeric.test(content)
      : /^(?:num-dot-decimal|numdotdecimal)$/.test(format) && numeric.test(normalized);
    const val = /^(?:fixed-zero|zerodash)$/.test(format ?? "") && /^[–—-]$/.test(normalized) ? 0
      : isNumeric
        ? Number(normalized) * 10 ** Number(attribute(opening, "scale") ?? 0) * (attribute(opening, "sign") === "-" ? -1 : 1)
        : NaN;
    if (!Number.isFinite(val)) continue;
    if (segments && context.start && context.end === filing.periodEnd && !context.apaRevenue
      && /^(?:RevenueFromContractWithCustomer(?:Including|Excluding)AssessedTax|Revenues?|SalesRevenueNet)$/.test(concept)) {
      segments.push({ product: context.product, concept: taxonomy + ":" + concept, member: context.member ?? "", unit, start: context.start, end: context.end, val });
    }
    if (context.member) continue; // Dimensioned amounts never enter consolidated financials.
    const key = [taxonomy, concept, unit, context.start ?? "", context.end].join("|");
    const existing = candidates.get(key);
    if (existing) {
      if (existing.epsClass === context.epsClass) {
        if (existing.point.val !== val) existing.conflict = true;
        continue;
      }
      if (existing.epsClass) continue;
    }
    candidates.set(key, {
      taxonomy, concept, unit, conflict: false, epsClass: context.epsClass,
      point: { start: context.start, end: context.end, val, form: filing.form, filed: filing.filed, accn: filing.accession },
    });
  }

  for (const { taxonomy, concept, unit, point, conflict, epsClass } of candidates.values()) {
    if (conflict) continue;
    const concepts = (facts.facts ??= {})[taxonomy] ??= {};
    const points = ((concepts[concept] ??= {}).units ??= {})[unit] ??= [];
    const existingIndex = points.findIndex(existing => existing.accn === point.accn && existing.start === point.start && existing.end === point.end);
    if (existingIndex === -1) {
      points.push(point);
    } else if (epsClass) {
      points[existingIndex] = point;
    }
  }
  return facts;
}
