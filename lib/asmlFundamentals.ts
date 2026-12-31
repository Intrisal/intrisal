import seed from "../data/asml-6k.json";
import type { EdgarFundamentals, QuarterlySeries } from "./edgar";
import type { StockHistory } from "./marketstack";
import { normalizedRate, operatingCash } from "./capitalReturns";
import { operatingReturn } from "./roic";

// ASML US GAAP 6-K exhibits, five-quarter tables. Monetary flows are EUR
// millions (except EPS). fx is the quarter-average USD/EUR from adjusted EPS.
// Cash and equity use the same closing FX as the saved USD balance sheet.
export type AsmlQuarter = typeof seed[number] & {
  debt: number; sti: number; shares: number; spot: number; accession: string;
};

export function asmlHistory(company?: Pick<EdgarFundamentals, "asmlQuarters">) {
  const statements = [...seed, ...(company?.asmlQuarters ?? [])];
  const ends = statements.map(row => row.end);
  const asmlFilings = statements.map(row => ({ date: row.end, filed: row.filed }));
  type Row = typeof statements[number];

  function flow(amount: (row: Row) => number): QuarterlySeries {
    return { ends, values: statements.map(row => amount(row) * row.fx / 1000) };
  }

  const revenue = flow(row => row.sales);
  const operatingIncome = flow(row => row.op);
  const pretax = flow(row => row.pretax);
  const tax = flow(row => -row.tax);
  const gross = flow(row => row.gross);
  const net = flow(row => row.net);
  const capex = flow(row => -row.capex);
  const freeCashFlow = flow(row => row.cfo + row.capex);

  function sum(series: QuarterlySeries, i: number, count = 4) {
    return series.values.slice(i + 1 - count, i + 1).reduce((a, b) => a + b, 0);
  }

  function asmlTrailing(end: string) {
    const i = ends.indexOf(end);
    return i < 3 ? { fcf: null, grossProfit: null } : { fcf: sum(freeCashFlow, i), grossProfit: sum(gross, i) };
  }

  function equityAt(i: number, balances: EdgarFundamentals["balances"]) {
    const cash = balances[ends[i]]?.cash;
    return cash == null ? null : statements[i].equity * cash / statements[i].cash;
  }

  function asmlSnapshot(legacy: EdgarFundamentals): EdgarFundamentals {
    const last = statements.at(-1)!;
    const balances = { ...legacy.balances };
    for (const row of company?.asmlQuarters ?? []) {
      balances[row.end] = {
        cash: row.cash * row.spot / 1000, debt: row.debt * row.spot / 1000,
        sti: row.sti * row.spot / 1000, debtSource: row.url, debtStatus: "reported",
        shares: row.shares / 1000, sharesEstimated: true,
      };
    }
    const balance = balances[last.end];
    const latest = company?.asmlQuarters?.at(-1);
    return {
      ...legacy, balances,
      ...(latest && { filingAccession: latest.accession, epsSplitBasisVersion: 5, epsSplitBasis: "ASML-discrete-6K" }),
      ticker: "ASML", cik: 937966, entityName: "ASML Holding", source: "edgar-6k",
      reportingCurrency: "USD", periodFrequency: "quarterly", asOf: last.filed, lastReportEnd: last.end,
      revenue, operatingIncome, pretax, tax, freeCashFlow,
      dilutedEps: { ends, values: statements.map(row => row.eps * row.fx) },
      cashBillions: balance?.cash ?? null, debtBillions: balance?.debt ?? null,
      sharesOutstandingBillions: balance?.shares ?? null, dividendPerShare: null,
      equityBillions: equityAt(ends.length - 1, balances),
    };
  }

  function asmlRatios(company: EdgarFundamentals, prices: StockHistory | null, quarterly: boolean) {
    const { balances } = company;
    const count = quarterly ? 1 : 4;
    function series(value: (i: number) => number | null) {
      const result: QuarterlySeries = { ends: [], values: [] };
      for (let i = count - 1; i < ends.length; i++) {
        const n = value(i);
        if (n == null || !Number.isFinite(n)) continue;
        result.ends.push(ends[i]);
        result.values.push(n);
      }
      return result;
    }
    const margin = (amount: QuarterlySeries) => series(i => 100 * sum(amount, i, count) / sum(revenue, i, count));
    function invested(i: number) {
      const balance = balances[ends[i]];
      const equity = equityAt(i, balances);
      if (equity == null || balance?.cash == null || balance.debt == null) return null;
      return equity + balance.debt - balance.cash + operatingCash(balance.cash, sum(revenue, i));
    }
    const taxes = new Map(ends.map((end, i) => [end, tax.values[i]]));
    const earnings = new Map(ends.map((end, i) => [end, pretax.values[i]]));
    const roic = series(i => {
      if (i < 7) return null;
      const start = invested(i - 4), end = invested(i);
      if (!start || start <= 0 || !end || end <= 0) return null;
      const rate = normalizedRate(ends, i, taxes, earnings);
      const income = sum(pretax, i);
      const result = operatingReturn(sum(operatingIncome, i), income, rate == null ? sum(tax, i) : income * rate, (start + end) / 2);
      return result == null ? null : result * 100;
    });
    return {
      profitMargin: margin(net), grossMargin: margin(gross), capexIntensity: margin(capex), roic,
      sharesOutstanding: series(i => balances[ends[i]]?.shares),
      fcfYield: series(i => {
        const shares = balances[ends[i]]?.shares;
        if (!prices || !shares) return null;
        const j = prices.dates.findLastIndex(date => date <= ends[i]);
        const price = prices.rawCloses?.[j];
        if (!price || Date.parse(ends[i]) - Date.parse(prices.dates[j]) > 7 * 86400000) return null;
        return 100 * sum(freeCashFlow, i, count) / (shares * price);
      }),
    };
  }
  return { asmlFilings, asmlTrailing, asmlSnapshot, asmlRatios };
}

export const { asmlFilings, asmlTrailing, asmlSnapshot } = asmlHistory();
export function asmlRatios(company: EdgarFundamentals, prices: StockHistory | null, quarterly: boolean) {
  return asmlHistory(company).asmlRatios(company, prices, quarterly);
}

// Match each return to the first day its inputs were public, not the fiscal close.
export function asmlSignalRoic(company: EdgarFundamentals) {
  const history = asmlHistory(company);
  const roic = history.asmlRatios(company, null, false).roic;
  const returns = new Map(roic.ends.map((end, i) => [end, roic.values[i]]));
  return history.asmlFilings.map(({ date, filed }) => ({
    end: date, available: filed, value: returns.get(date) ?? null,
  }));
}
