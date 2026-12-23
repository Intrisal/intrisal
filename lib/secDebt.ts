import periodData from "../data/sec-period-debt.json" with { type: "json" };
import reviewed from "../data/sec-debt.json" with { type: "json" };
import type { EdgarFundamentals, FactPoint } from "./edgar";

type Entry = {
  cik: number;
  currency: string;
  balances: Record<string, [billions: number, filing: string, evidence: string]>;
};

// Reviewed period-specific borrowings. Undrawn commitments, letters of credit
// and separately disclosed operating leases are not funded loans.
const debt: Record<string, Entry> = reviewed as unknown as Record<string, Entry>;

// Consolidated balance-sheet components and explicit borrowing disclosures
// are evidence only for the matched fiscal date.
const periods = periodData as unknown as Record<string, Entry>;

export function supplementalDebt(ticker: string, cik: number, currency: string, end: string) {
  const period = periods[ticker];
  const exact = period?.balances?.[end];
  if (exact && period.cik === Number(cik) && period.currency === currency) {
    const [amount, source] = exact;
    return {
      debt: amount,
      debtStatus: amount === 0 ? "confirmed_zero" as const : "reported" as const,
      debtSource: "SEC period only " + source,
    };
  }
  const entry = debt[ticker];
  if (!entry || entry.cik !== Number(cik) || entry.currency !== currency) return;
  const point = entry.balances[end];
  if (!point) return;
  const [amount, filing, evidence] = point;
  return {
    debt: amount,
    debtStatus: amount === 0 ? "confirmed_zero" as const : "reported" as const,
    debtSource: filing.startsWith("https:") ? filing : `SEC Company Facts ${filing} (${evidence})`,
  };
}

export function restoreDebt(ticker: string, filing: EdgarFundamentals) {
  if (!debt[ticker] && !periods[ticker]) return filing;
  const balances = { ...filing.balances };
  for (const [end, balance] of Object.entries(balances)) {
    if (balance.debt != null) continue;
    const verified = supplementalDebt(ticker, Number(filing.cik), filing.reportingCurrency ?? "USD", end);
    if (verified) balances[end] = { ...balance, ...verified };
  }
  return { ...filing, balances, debtBillions: filing.debtBillions ?? balances[filing.lastReportEnd ?? ""]?.debt ?? null };
}

// Use only complete totals or components from the same filing. A single
// noncurrent amount cannot establish the absence of short-term borrowing.
export function debtByPeriod(points: (tag: string) => FactPoint[]) {
  const formulas = [
    ["DebtCurrentAndNoncurrent"], ["DebtLongtermAndShorttermCombinedAmount"],
    ["Borrowings"], ["LoansAndBorrowings"], ["DebtAndCapitalLeaseObligations"],
    ["DebtAndFinanceLeaseObligations"], ["LongTermDebtNoncurrent", "DebtCurrent"],
    ["BorrowingsNoncurrent", "BorrowingsCurrent"], ["NoncurrentBorrowings", "CurrentBorrowings"],
    ["LoansAndBorrowingsNoncurrent", "LoansAndBorrowingsCurrent"],
    ["LongTermDebt", "ShortTermBorrowings"],
    ["LongTermDebtNoncurrent", "LongTermDebtCurrent", "ShortTermBorrowings"],
  ];
  const periods = new Map<string, Map<string, FactPoint>>();
  for (const tag of new Set(formulas.flat())) {
    for (const point of points(tag)) {
      if (point.start || !point.accn || !Number.isFinite(point.val) || point.val < 0) continue;
      const facts = periods.get(point.end) ?? new Map<string, FactPoint>();
      const prior = facts.get(tag);
      if (!prior || (point.filed ?? "") > (prior.filed ?? "")) facts.set(tag, point);
      periods.set(point.end, facts);
    }
  }
  const result = new Map<string, { debt: number; debtSource: string }>();
  for (const [end, facts] of periods) {
    for (const tags of formulas) {
      const first = facts.get(tags[0]);
      if (!first || !tags.every(tag => facts.get(tag)?.accn === first.accn)) continue;
      const value = tags.reduce((sum, tag) => sum + facts.get(tag)!.val, 0);
      if (value < Math.max(facts.get("LongTermDebtNoncurrent")?.val ?? 0,
        facts.get("DebtCurrent")?.val ?? 0, facts.get("LongTermDebt")?.val ?? 0)) continue;
      result.set(end, { debt: value / 1e9, debtSource: "SEC Company Facts " + first.accn + " (" + tags.join(" + ") + ")" });
      break;
    }
  }
  return result;
}
