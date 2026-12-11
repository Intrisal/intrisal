import { DAY_MS, isFiscalQuarterGap } from "@/lib/fiscalQuarter";

const alphabetExposure = {
  reason: "AI answer engines can divert search queries or change where ads can be shown, exposing Alphabet’s search advertising revenue.",
  counterpoint: "Google can distribute Gemini and AI-powered answers through Search and develop ad formats around those experiences.",
  source: "https://www.sec.gov/Archives/edgar/data/1652044/000165204426000018/goog-20251231.htm",
  reviewed: "2026-12-11",
} as const;

export const disruptionExposure = {
  ADBE: {
    reason: "Generative AI can produce images, video and other content directly, potentially replacing some Creative Cloud tasks.",
    counterpoint: "Adobe can sell AI through Firefly and integrate it into existing professional editing and review workflows.",
    source: "https://www.sec.gov/Archives/edgar/data/796343/000079634326000003/adbe-20251128.htm",
    reviewed: "2026-12-11",
  },
  CRM: {
    reason: "AI agents can automate work done by sales and support users, potentially reducing demand for paid seats.",
    counterpoint: "Salesforce can monetize Agentforce usage and build on the customer data and workflows already on its platform.",
    source: "https://www.sec.gov/Archives/edgar/data/1108524/000110852426000060/crm-20260131.htm",
    reviewed: "2026-12-11",
  },
  GOOG: alphabetExposure,
  GOOGL: alphabetExposure,
  ACN: {
    reason: "AI coding and automation can reduce billable effort on time-and-materials consulting and managed-service contracts.",
    counterpoint: "Accenture can sell AI implementation and benefit from lower delivery costs on fixed-price or outcome-based work.",
    source: "https://www.sec.gov/Archives/edgar/data/1467373/000146737326000049/acn-20260831.htm",
    reviewed: "2026-12-11",
  },
  CHTR: {
    reason: "Fiber-to-the-home and fixed wireless offer substitutes for Spectrum residential broadband, increasing pressure on subscriber growth and pricing.",
    counterpoint: "Charter can upgrade its existing cable network and bundle broadband with Spectrum Mobile.",
    source: "https://www.sec.gov/Archives/edgar/data/1091667/000109166726000017/chtr-20251231.htm",
    reviewed: "2026-12-11",
  },
  CMCSA: {
    reason: "Fiber and fixed wireless can displace residential broadband subscriptions, while streaming reduces demand for paid TV bundles.",
    counterpoint: "Comcast can upgrade broadband, bundle mobile service and monetize streaming through Peacock.",
    source: "https://www.sec.gov/Archives/edgar/data/1166691/000162828026004994/cmcsa-20251231.htm",
    reviewed: "2026-12-11",
  },
  CTSH: {
    reason: "AI-assisted application development and support can reduce billable hours for labor-based software services or shift pricing toward outcomes.",
    counterpoint: "Cognizant can sell AI modernization work and capture some delivery savings on fixed-price contracts.",
    source: "https://www.sec.gov/Archives/edgar/data/1058290/000105829026000008/ctsh-20251231.htm",
    reviewed: "2026-12-11",
  },
  GDDY: {
    reason: "AI website builders can create and publish small-business sites outside GoDaddy, reducing demand for its paid website-building and marketing tools.",
    counterpoint: "GoDaddy can bundle Airo with its existing domain, hosting and commerce services.",
    source: "https://www.sec.gov/Archives/edgar/data/1609711/000160971126000010/gddy-20251231.htm",
    reviewed: "2026-12-11",
  },
  IT: {
    reason: "AI assistants can answer routine technology research questions directly, reducing visits to Gartner sites and potentially weakening demand for some research subscriptions.",
    counterpoint: "Gartner can differentiate through proprietary research, analyst access and AskGartner.",
    source: "https://www.sec.gov/Archives/edgar/data/749251/000074925126000112/it-20251231.htm",
    reviewed: "2026-12-11",
  },
  NOW: {
    reason: "Third-party AI agents could handle routine IT and employee-service requests in other platforms, reducing the need for some paid ServiceNow workflows.",
    counterpoint: "ServiceNow can orchestrate internal and third-party agents on its platform and sell governance and automation through Now Assist.",
    source: "https://www.sec.gov/Archives/edgar/data/1373715/000137371526000007/now-20251231.htm",
    reviewed: "2026-12-11",
  },
  PYPL: {
    reason: "Checkout options embedded in devices, browsers and merchant platforms can divert transactions from PayPal-branded checkout.",
    counterpoint: "PayPal can defend merchant and consumer adoption through Venmo, branded checkout, and its own wallet integrations.",
    source: "https://www.sec.gov/Archives/edgar/data/1633917/000163391726000024/pypl-20251231.htm",
    reviewed: "2026-12-11",
  },
  WDAY: {
    reason: "Specialized AI tools can automate recruiting and employee-service work in other applications, putting pressure on demand for some Workday add-ons.",
    counterpoint: "Workday can integrate agents into its HR and finance platform and use its existing customer relationships to distribute them.",
    source: "https://www.sec.gov/Archives/edgar/data/1327811/000132781126000014/wday-20260131.htm",
    reviewed: "2026-12-11",
  },
  ZM: {
    reason: "Meeting tools bundled into productivity subscriptions can replace paid Zoom seats, especially as those suites integrate AI meeting summaries and workflow tools.",
    counterpoint: "Zoom can differentiate through its independent meeting platform, AI Companion and business communications products.",
    source: "https://www.sec.gov/Archives/edgar/data/1585521/000158552126000030/zm-20260131.htm",
    reviewed: "2026-12-11",
  },
} as const;

export type DisruptionTicker = keyof typeof disruptionExposure;
export function isDisruptionTicker(ticker: string): ticker is DisruptionTicker {
  return Object.hasOwn(disruptionExposure, ticker);
}

export type DisruptionQuarter = { end: string; revenue: number; operating?: number; fcf?: number; income?: number };
const tests = [
  { label: "Revenue growth", benchmark: "prior three-year average growth", threshold: 3 },
  { label: "Operating margin", benchmark: "prior five-year median", threshold: 2 },
  { label: "Free cash flow conversion", benchmark: "year-ago conversion", threshold: 15 },
] as const;

export function disruptionHistory(quarters: DisruptionQuarter[]) {
  const trailing = quarters.map(({ end }, index) => {
    const window = quarters.slice(Math.max(0, index - 3), index + 1);
    if (window.length !== 4 || !window.slice(1).every((q, i) =>
      isFiscalQuarterGap((Date.parse(q.end) - Date.parse(window[i].end)) / DAY_MS))) return null;
    const sum = (key: "revenue" | "operating" | "fcf" | "income") =>
      window.reduce((total, q) => total + (q[key] ?? NaN), 0);
    const revenue = sum("revenue");
    const income = sum("income");
    return { end, revenue, margin: revenue > 0 ? sum("operating") / revenue * 100 : NaN,
      conversion: income > 0 ? sum("fcf") / income * 100 : NaN };
  });
  const yearAgo = (index: number, years: number) => {
    const end = Date.parse(quarters[index].end);
    const match = quarters.findIndex(q => Math.abs((end - Date.parse(q.end)) / DAY_MS - 365.25 * years) <= 16);
    return trailing[match];
  };
  const growth = (current?: number, previous?: number) =>
    current !== undefined && previous !== undefined && previous > 0 ? (current / previous - 1) * 100 : NaN;
  const readings = trailing.map((row, index) => {
    const prior = yearAgo(index, 1);
    const older = [1, 2, 3, 4].map(year => yearAgo(index, year));
    const growthAverage = older.slice(0, 3).reduce((total, entry, i) =>
      total + growth(entry?.revenue, older[i + 1]?.revenue), 0) / 3;
    const margins = trailing.slice(Math.max(0, index - 20), index).filter(item => item !== null);
    const marginHistory = margins.map(item => item.margin).sort((a, b) => a - b);
    const uninterrupted = margins.length === 20 && !!row && [...margins, row].slice(1).every((item, i) =>
      isFiscalQuarterGap((Date.parse(item.end) - Date.parse(margins[i].end)) / DAY_MS));
    const median = uninterrupted && marginHistory.every(Number.isFinite)
      ? (marginHistory[9] + marginHistory[10]) / 2 : NaN;
    return [
      [growth(row?.revenue, prior?.revenue), growthAverage],
      [row?.margin ?? NaN, median],
      [row?.conversion ?? NaN, prior?.conversion ?? NaN],
    ];
  });
  return quarters.map(({ end }, index) => {
    const consecutive = index > 0 && isFiscalQuarterGap((Date.parse(end) - Date.parse(quarters[index - 1].end)) / DAY_MS);
    const checks = tests.map((test, testIndex) => {
      const [value, benchmark] = readings[index][testIndex];
      const previous = consecutive ? readings[index - 1][testIndex] : undefined;
      const available = [value, benchmark, ...(previous ?? [NaN])].every(Number.isFinite);
      return {
        ...test, value: Number.isFinite(value) ? value : null, comparison: Number.isFinite(benchmark) ? benchmark : null,
        deteriorating: available && previous ? benchmark - value >= test.threshold && previous[1] - previous[0] >= test.threshold : null,
      };
    });
    return { end, checks, warning: checks.filter(check => check.deteriorating).length >= 2 };
  });
}

export type DisruptionReading = ReturnType<typeof disruptionHistory>[number];
export type DisruptionResults = Partial<Record<DisruptionTicker, DisruptionReading | null>>;
