const segmentRevenueSuffix = / Segment Revenue(?: \(Annual\))?$/;

export function companyKpiTicker(ticker: string): string {
  return ticker === "GOOGL" ? "GOOG" : ticker;
}

export function segmentRevenueName(label: string): string | null {
  return segmentRevenueSuffix.test(label) ? label.replace(segmentRevenueSuffix, "") : null;
}

export function normalizeSegmentRevenueLabel(ticker: string, label: string): string {
  if (ticker === "SPCX" && segmentRevenueName(label) === "AI") {
    // The September 2026 10-Q identifies SI as the renamed AI segment.
    return label.replace(/^AI /, "SI ");
  }
  if (ticker === "PWR" && label === "Electric Power Segment Revenue (Annual)") {
    // The 2025 10-K identifies Electric as the reportable segment behind this tag.
    return "Electric Segment Revenue (Annual)";
  }
  return label;
}
