import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// Like the other API tests, run the real TS modules against isolated stores.
function load(name, mocks = {}) {
  const modules = new Map(Object.entries(mocks));
  function local(id) {
    if (modules.has(id)) return modules.get(id);
    assert.ok(id.startsWith("@/"), `Unexpected dependency: ${id}`);
    const source = readFileSync(new URL(`../${id.slice(2)}.ts`, import.meta.url), "utf8");
    const js = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exports = {};
    modules.set(id, exports);
    new Function("exports", "require", js)(exports, local);
    return exports;
  }
  return local(name);
}

const { quarterlyRisk, assessRisk, selectSuggestions } = load("@/lib/investRisk");

test("risk bands and saved scores use the same cutoffs", () => {
  const { businessRiskBand } = load("@/lib/museDisruption");
  assert.deepEqual([0,1,2,3,4,5,6,7,8,9,10,11,5.5].map(businessRiskBand),
    [null,"very-low","very-low","low","low","med","med","med","high","high","high",null,null]);
  const { businessRiskScore } = load("@/lib/businessRiskScore", {
    "@/data/business-risk-score-pilot.json": { default: { asOf: "2026-12-21", scores: { DOC: 5 } } },
  });
  assert.deepEqual(businessRiskScore("DOC", "very-low", "2026-12-15"), { value: 5, band: "med", mismatch: true });
  assert.equal(businessRiskScore("DOC", "low", "2026-12-22"), null);
  assert.equal(businessRiskScore("DOC", "high", "2026-12-22", 8).value, 8);
});
const now = Date.parse("2026-12-17T23:00:00Z");
const dates = ["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31",
  "2025-09-30", "2025-06-30", "2025-03-31", "2024-12-31"];
function quarters(growth = [0, 0, 0, 0], marginMove = 0) {
  return dates.map((quarter, i) => {
    const revenue = [200, 300, 100, 500][i % 4] * (1 + (growth[i] ?? 0) / 100);
    return { quarter, reporting_currency: "USD", revenue, operating_income: revenue * (20 + (i === 0 ? marginMove : 0)) / 100 };
  });
}
const tag = { business_model_risk: "low", cyclicality: "low", tagged_date: "2026-12-15", cycle_position: "unknown" };
const stable = quarterlyRisk(quarters());
const assessment = assessRisk(tag, stable, now);
const row = (ticker, fields = {}) => ({
  ticker, signal: "Strong Buy", signalRuleVersion: 2, caution: false, gap: 15, revenueGrowth: 14,
  sector: "Technology", industry: "Software", marketCapBillions: 10, price: 123, priceAsOf: "2026-12-17", ...fields,
});

test("quarterly growth dispersion, contraction and operating margins set strict independent floors", () => {
  assert.equal(stable.band, 1, "predictable seasonality isn't volatility");
  assert.equal(quarterlyRisk(quarters([50, 50, 50, 50])).band, 1, "growth level isn't variability");
  for (const [threshold, expected] of [[1, 1], [1.01, 2], [2, 2], [2.01, 3], [4, 3], [4.01, 4]]) {
    assert.equal(quarterlyRisk(quarters([10 * threshold])).band, expected);
    assert.equal(quarterlyRisk(quarters(Array(4).fill(-5 * threshold))).band, expected);
    assert.equal(quarterlyRisk(quarters([], 3 * threshold)).band, expected);
  }
  const losses = quarters().map(q => ({ ...q, operating_income: -q.operating_income }));
  assert.equal(quarterlyRisk(losses).band, 3);
});

test("gaps, duplicates, inconsistent currencies, invalid figures and stale reports are not low risk", () => {
  assert.equal(quarterlyRisk(quarters().slice(1)), null);
  for (const change of [{ quarter: dates[1] }, { quarter: "2026-02-30" }, { quarter: "2024-03-01" },
    { reporting_currency: "CAD" }, { revenue: 0 }, { operating_income: null }, { revenue: Infinity }]) {
    const bad = quarters();
    Object.assign(bad[2], change);
    assert.equal(quarterlyRisk(bad), null);
  }
  for (const invalid of [{ cyclicality: "insufficient-data" }, { business_model_risk: undefined },
    { business_model_risk: "erroneous" }, { tagged_date: "2026-12-18" }, { tagged_date: "2026-07-01" }]) {
    assert.equal(assessRisk({ ...tag, ...invalid }, stable, now), null);
  }
  assert.equal(assessRisk(tag, { ...stable, end: "2026-06-01" }, now), null);
});

test("Risk Outlook can raise risk, cap a Strong Buy or force Sell, never lower measured risk", () => {
  const risk = (fields, financials = stable) => ({ ...assessRisk({ ...tag, ...fields }, financials, now), issuer: "1" });
  assert.equal(risk({ cyclicality: "med" }).band, 2);
  assert.equal(risk({ business_model_risk: "med" }).band, 3);
  assert.equal(risk({ business_model_risk: "very-low" }, quarterlyRisk(quarters([90]))).band, 4);
  const outlook = {
    A: risk({ business_model_risk: "high" }),
    B: risk({ cyclicality: "high", cycle_position: "near_peak" }),
    C: risk({ cyclicality: "med" }),
  };
  const rows = Object.keys(outlook).map(ticker => row(ticker));
  assert.deepEqual(selectSuggestions(rows, outlook, 3, now), []);
  const ideas = selectSuggestions(rows, outlook, 4, now);
  assert.deepEqual(ideas.map(({ ticker, signal }) => [ticker, signal]), [["B", "Buy"]]);
  assert.match(ideas[0].reason, /peak/);
});

test("exact tier, no stale or incomplete signals, no price-based risk or duplicate share classes", () => {
  const rows = [row("GOOG"), row("GOOGL", { price: 200, change: -80 }), row("OTHER", { signal: "Hold" }),
    ...[{ signal: "Sell" }, { priceAsOf: "2026-12-01" }, { signal: "unknown" }, { priceAsOf: "2027-01-01" },
      { caution: true }, { signalRuleVersion: 1 }, { gap: null }, { revenueGrowth: null }, { price: null }]
      .map((fields, i) => row(`BAD${i}`, { ...fields, industry: "Other", sector: "Energy" }))];
  const risks = Object.fromEntries(rows.map(({ ticker }) => [ticker, { ...assessment, issuer: ticker.replace("GOOGL", "GOOG") }]));
  const ideas = selectSuggestions(rows, risks, 1, now);
  assert.deepEqual(ideas.map(idea => idea.ticker), ["GOOG", "OTHER"]);
  assert.deepEqual(selectSuggestions(rows, risks, 2, now), []);
});

test("screen requires the size floor and uses the screener valuation sort within signals", () => {
  const rows = [row("A", { gap: -4 }), row("B", { gap: -10 }), row("C", { gap: -50, marketCapBillions: .9 }),
    row("D", { gap: -80, marketCapBillions: null })];
  const risks = Object.fromEntries(rows.map(({ ticker }) => [ticker, { ...assessment, issuer: ticker }]));
  assert.deepEqual(selectSuggestions(rows, risks, 1, now).map(item => item.ticker), ["B", "A"]);
});

test("selection is deterministic and bounded to 12 names, 3 per sector and 2 per industry", () => {
  const rows = Array.from({ length: 40 }, (_, i) => row(`S${i}`, {
    sector: `sector${i % 4}`, industry: `industry${i % 8}`, revenueGrowth: i,
  }));
  const risks = Object.fromEntries(rows.map(({ ticker }) => [ticker, { ...assessment, issuer: ticker }]));
  const ideas = selectSuggestions(rows, risks, 1, now);
  assert.equal(ideas.length, 12);
  assert.deepEqual(ideas, selectSuggestions([...rows].reverse(), risks, 1, now));
  const chosen = rows.filter(row => ideas.some(idea => idea.ticker === row.ticker));
  for (const row of chosen) {
    assert.ok(chosen.filter(other => other.sector === row.sector).length <= 3);
    assert.ok(chosen.filter(other => other.industry === row.industry).length <= 2);
  }
});

function marketFixture() {
  const reads = { active: 0, snapshot: 0, financials: 0, screen: 0, ratings: 0 };
  const run = { run_id: "first", as_of: tag.tagged_date, rubric_version: "rubric-v3" };
  const screen = { rows: ["A", "B", "C", "D"].map(ticker => row(ticker)), computed_at: "2026-12-17T22:00:00+00:00" };
  const stocks = ["A", "B", "C", "D", "E", "ETF", "OLD", "ASML"];
  const { investSuggestions } = load("@/lib/investSuggestions", {
    "../data/invest-price-bands.json": {date:"2026-12-17",bands:{A:1,B:1,C:1,D:1,E:1}},
    "next/cache": { unstable_cache(fn) {
      const cache = new Map();
      return (key,...args) => { if (!cache.has(key)) cache.set(key, fn(key,...args)); return cache.get(key); };
    } },
    "@/lib/stockStore": {
      readRiskPrices: async () => Array.from({length:780}, (_,i)=>({ date:new Date(now-i*86400000).toISOString().slice(0,10), adjusted_close:100+Math.sin(i) })),
      isStoredFund: () => false,
      readStrongBuysCache: async () => { reads.screen++; return screen; },
    },
    "@/lib/market": { listingExchange: () => "NASDAQ", isKnownFund: ticker => ticker === "ETF", isDisplayQuarantinedTicker: () => false },
    "@/lib/sectorCatalog": { stockClassification: () => ({ sector: "Technology", industry: "Software" }) },
    "@/lib/adminData": { adminData: async (table, { query, ...options }) => {
      assert.deepEqual(options, {});
      if (table === "tickers") {
        reads.financials++;
        assert.equal(query["quarters.limit"], "8");
        assert.equal(query["quarters.order"], "quarter.desc");
        return stocks.map((ticker, i) => ({ ticker, cik: i + 1, quarters: quarters(), latest: ticker === "OLD" ? "2026-10-01" : dates[0] }));
      }
      if (table === "current_stock_ratings") {
        reads.ratings++;
        assert.equal(query.dirty_at, "is.null");
        return screen.rows.filter(row => row.ticker !== "C").map(({ ticker, signal, priceAsOf }) =>
          ({ ticker, signal: ticker === "D" ? "Sell" : signal, price_date: priceAsOf }));
      }
      assert.equal(table, "muse_disruption_snapshots");
      if (query.active) { reads.active++; return [run]; }
      reads.snapshot++;
      assert.equal(query.run_id, "eq." + run.run_id);
      return [{ snapshot: Object.fromEntries(stocks.map(ticker => [ticker, {
        ...tag, ticker, business_model_risk: ticker === "B" || run.run_id === "second" ? "high" : "low",
      }])) }];
    } },
  });
  return { investSuggestions, reads, run, screen };
}

test("shared bulk caches, market-wide bands, active-run replacement and real screener time", async t => {
  t.mock.method(Date, "now", () => now);
  const { investSuggestions, reads, run } = marketFixture();
  const [first, fourth] = await Promise.all([investSuggestions(1), investSuggestions(4)]);
  assert.deepEqual(first.bands, { A: 1, B: 4, C: 1, D: 1, E: 1 });
  assert.deepEqual(fourth.bands, first.bands);
  assert.deepEqual(fourth.suggestions, []);
  assert.deepEqual(first.suggestions.map(row => row.ticker), ["A"]);
  assert.equal(first.asOf, "2026-12-17T22:00:00.000Z");
  await investSuggestions(2);
  assert.deepEqual(reads, { active: 2, snapshot: 1, financials: 1, screen: 1, ratings: 1 });
  run.run_id = "second";
  assert.deepEqual((await investSuggestions(1)).suggestions, []);
  assert.equal(reads.snapshot, 2);
  run.rubric_version = "rubric-v2";
  await assert.rejects(investSuggestions(1), /Risk Outlook/);
});

test("a stale full scan is unavailable even if ratings still exist", async t => {
  t.mock.method(Date, "now", () => now);
  const { investSuggestions, screen } = marketFixture();
  screen.computed_at = "2026-12-14T18:00:00Z";
  await assert.rejects(investSuggestions(1), /Stale screener/);
});

test("the route checks session, revocation, entitlement, research budget and tier before loading stocks", async () => {
  let account = null, retry = 0, calls = 0;
  const { GET } = load("@/app/api/invest/suggestions/route", {
    "@/lib/authSession": { getSessionFromCookieHeader: cookie => cookie && { sub: "user" } },
    "@/lib/sessionAccount": { readSessionAccount: () => account },
    "@/lib/billing": { hasProductEntitlement: user => user.paid },
    "@/lib/productRequestBudget": {
      requestBudget: path => path === "/api/signals/strong-buys" && { group: "research" },
      consumeProductBudget: () => retry,
    },
    "@/lib/investSuggestions": { investSuggestions(tier) { calls++; return { tier }; } },
  });
  const request = (query = "tier=2", cookie = "session") => GET(new Request(`https://example.invalid/?${query}`, { headers: { cookie } }));
  assert.equal((await request()).status, 401);
  account = { paid: false };
  assert.equal((await request()).status, 403);
  account.paid = true;
  assert.equal((await request("tier=1", "")).status, 401);
  retry = 14;
  const busy = await request();
  assert.equal(busy.status, 429);
  assert.equal(busy.headers.get("Retry-After"), "14");
  retry = 0;
  for (const query of ["", "tier=0", "tier=5", "tier=1.0", "tier=1&tier=2"]) assert.equal((await request(query)).status, 400);
  assert.equal(calls, 0);
  const result = await request();
  assert.equal(result.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(await result.json(), { tier: 2 });
});
