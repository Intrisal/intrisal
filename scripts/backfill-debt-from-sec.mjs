import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Recheck only issuers with debt gaps. This uses SEC Company Facts and never
// requests market prices from Marketstack.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith("@/")
      ? pathToFileURL(resolve(specifier.slice(2) + ".ts")).href : specifier, context);
  },
});

const { fetchEdgarFundamentals } = await import("../lib/edgar.ts");
const { saveFundamentals, valuationAuditTickers } = await import("../lib/stockStore.ts");

const candidates = (await valuationAuditTickers()).filter(({ cik, edgar_snapshot }) =>
  cik && edgar_snapshot && Object.values(edgar_snapshot.balances ?? {}).some((balance) =>
    (balance.debtStatus ?? (balance.debt == null ? "unknown" : "reported")) === "unknown"));
let companiesChecked = 0;
let tickersImproved = 0;
let quartersImproved = 0;
const unresolved = [];
const failed = [];

for (const { ticker, cik, edgar_snapshot: previous } of candidates) {
  try {
    const refreshed = await fetchEdgarFundamentals(ticker, false, { cik });
    companiesChecked++;
    if (!refreshed) {
      unresolved.push(ticker);
      continue;
    }
    const improvedDates = Object.entries(refreshed.balances).flatMap(([date, balance]) => {
      const prior = previous.balances?.[date];
      const priorStatus = prior?.debtStatus ?? (prior?.debt == null ? "unknown" : "reported");
      const freshStatus = balance.debtStatus ?? (balance.debt == null ? "unknown" : "reported");
      return priorStatus === "unknown" && freshStatus !== "unknown" && balance.debt != null ? [date] : [];
    });
    if (!improvedDates.length) {
      unresolved.push(ticker);
      continue;
    }
    await saveFundamentals(ticker, refreshed);
    tickersImproved++;
    quartersImproved += improvedDates.length;
  } catch (error) {
    failed.push({ ticker, message: error instanceof Error ? error.message : String(error) });
  }
  if (companiesChecked % 25 === 0) {
    console.log(JSON.stringify({ companiesChecked, candidates: candidates.length, tickersImproved, quartersImproved, failed: failed.length }));
  }
}

console.log(JSON.stringify({ companiesChecked, candidates: candidates.length, tickersImproved, quartersImproved, unresolved, failed }));
if (failed.length) process.exitCode = 1;
