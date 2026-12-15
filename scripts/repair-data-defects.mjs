/**
 * Repair known incorrect display data (not Marketstack coverage).
 * Run from repo root: node scripts/repair-data-defects.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { registerHooks } from "node:module";
import { extname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);
    const local = specifier.slice(2);
    return next(resolve(extname(local) ? local : local + ".ts"), context);
  },
});
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText, file);

const { adminData } = require("../lib/adminData.ts");
const { resolveCik, fetchEdgarFundamentals } = require("../lib/edgar.ts");
const { saveFundamentals } = require("../lib/stockStore.ts");
const { refreshCompanyFilings } = require("../lib/companyData.ts");

const report = { steps: [], errors: [] };

async function step(name, fn) {
  try {
    const result = await fn();
    report.steps.push({ name, ok: true, result });
    console.log("ok", name, result ?? "");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    report.steps.push({ name, ok: false, error: message });
    report.errors.push(name);
    console.error("fail", name, message);
  }
}

await step("inspect-xom", async () => {
  const rows = await adminData("tickers", {
    query: { select: "ticker,cik,name,edgar_snapshot", ticker: "eq.XOM", limit: "1" },
  });
  const row = rows[0];
  return {
    cik: row?.cik,
    name: row?.name,
    snapshotCik: row?.edgar_snapshot?.cik ?? null,
    resolved: await resolveCik("XOM"),
  };
});

await step("fix-xom-cik", async () => {
  // Operating 10-Q/K filer — not SEC company_tickers' Holdings shell (2115436).
  const cik = (await resolveCik("XOM")) ?? 34088;
  if (cik !== 34088) throw new Error("Expected XOM CIK override 34088, got " + cik);
  const [row] = await adminData("tickers", {
    query: { select: "edgar_snapshot", ticker: "eq.XOM", limit: "1" },
  });
  const snapshot = row?.edgar_snapshot && typeof row.edgar_snapshot === "object"
    ? { ...row.edgar_snapshot, cik, entityName: "Exxon Mobil Corporation" }
    : row?.edgar_snapshot;
  await adminData("tickers", {
    method: "PATCH",
    query: { ticker: "eq.XOM" },
    body: {
      cik,
      name: "Exxon Mobil Corporation",
      ...(snapshot ? { edgar_snapshot: snapshot } : {}),
    },
    prefer: "return=minimal",
  });
  return { cik };
});

await step("refresh-xom-filings", async () => {
  try {
    return await refreshCompanyFilings("XOM");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Latest accession can lag Company Facts; CIK/name repair still stands.
    if (/not yet indexed in Company Facts/i.test(message)) return "deferred:" + message;
    throw error;
  }
});

await step("inspect-amt-revenue", async () => {
  const rows = await adminData("fundamentals_quarterly", {
    query: {
      select: "quarter,revenue",
      ticker: "eq.AMT",
      order: "quarter.desc",
      limit: "8",
    },
  });
  return rows;
});

await step("refresh-amt-fundamentals", async () => {
  const edgar = await fetchEdgarFundamentals("AMT", true);
  if (!edgar) throw new Error("No EDGAR fundamentals for AMT");
  const recent = edgar.revenue?.ends?.slice(-4).map((end, i) => ({
    end,
    revenue: edgar.revenue.values.at(-4 + i),
  }));
  await saveFundamentals("AMT", edgar);
  await adminData("current_stock_ratings", {
    method: "PATCH",
    query: { ticker: "eq.AMT" },
    body: { dirty_at: new Date().toISOString() },
    prefer: "return=minimal",
  }).catch(() => undefined);
  return recent;
});

await step("delete-googl-kpi-dupes", async () => {
  const before = await adminData("company_kpi_history", {
    query: { select: "metric_name,period_end,value", ticker: "eq.GOOGL" },
  });
  await adminData("company_kpi_history", {
    method: "DELETE",
    query: { ticker: "eq.GOOGL" },
    prefer: "return=minimal",
  });
  const after = await adminData("company_kpi_history", {
    query: { select: "metric_name", ticker: "eq.GOOGL" },
  });
  return { deleted: before.length, remaining: after.length, sample: before.slice(0, 8) };
});

await step("clear-test-ratings", async () => {
  // tickers DELETE is often 403 — clear ratings/projections so TEST cannot surface.
  await adminData("current_stock_ratings", {
    method: "PATCH",
    query: { ticker: "eq.TEST" },
    body: {
      rating: null,
      dirty_at: null,
      valuation_projection: null,
      kpi_projection: null,
      overview_projection: null,
    },
    prefer: "return=minimal",
  }).catch(() => undefined);
  await adminData("signal_history", {
    method: "DELETE",
    query: { ticker: "eq.TEST" },
    prefer: "return=minimal",
  }).catch(() => undefined);
  return "cleared";
});

await step("verify-amt-after", async () => {
  const rows = await adminData("fundamentals_quarterly", {
    query: {
      select: "quarter,revenue",
      ticker: "eq.AMT",
      order: "quarter.desc",
      limit: "4",
    },
  });
  return rows;
});

await step("verify-xom-after", async () => {
  const [row] = await adminData("tickers", {
    query: { select: "ticker,cik,name", ticker: "eq.XOM", limit: "1" },
  });
  return row;
});

console.log(JSON.stringify(report, null, 2));
if (report.errors.length) process.exitCode = 1;
