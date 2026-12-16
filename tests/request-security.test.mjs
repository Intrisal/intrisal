import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

test("signal alerts use publication time and respect watchlist membership and rule activation", async () => {
  const route = load("../app/api/alerts/route", {
    "@/lib/market": { displayCompanyName: ticker => ticker },
    "@/lib/auth": {
      getSession: async () => ({ sub: "owner" }),
      readSignalAlerts: async () => ({
        lastReadAt: "2026-12-15T17:00:00Z",
        rules: [
          { ticker: "MU", signals: ["Buy"], updatedAt: "2026-12-15T15:00:00Z" },
          { ticker: "AMD", signals: ["Buy"], updatedAt: "2026-12-15T19:00:00Z" },
        ],
      }),
    },
    "@/lib/watchlistStore": { readUserWatchlist: async () => ["NVDA"] },
    "@/lib/stockStore": { hasStockStore: () => true, readTickerNames: async () => ({}) },
    "@/lib/adminData": { adminData: async () => [
      { id: 3, ticker: "MU", previous_signal: "Strong Buy", signal: "Buy", published_at: "2026-12-15T18:00:00Z" },
      { id: 2, ticker: "AMD", previous_signal: "Strong Buy", signal: "Buy", published_at: "2026-12-15T18:00:00Z" },
      { id: 1, ticker: "NVDA", previous_signal: "Hold", signal: "Buy", published_at: "2026-12-15T16:00:00Z" },
    ] },
  });
  const { notifications } = await (await route.GET()).json();
  assert.deepEqual(notifications.map(({ ticker, kind, unread }) => [ticker, kind, unread]), [
    ["MU", "rule", true], ["NVDA", "change", false],
  ]);
  assert.equal(notifications[0].publishedAt, "2026-12-15T18:00:00Z");
});

function load(name, overrides = {}) {
  const cache = new Map();
  function loadPath(fileUrl) {
    const key = fileUrl.href;
    if (cache.has(key)) return cache.get(key);
    const require = createRequire(fileUrl);
    const compiled = ts.transpileModule(readFileSync(fileUrl, "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exports = {};
    cache.set(key, exports);
    new Function("exports", "require", compiled)(exports, (module) => {
      if (Object.hasOwn(overrides, module)) return overrides[module];
      if (module.startsWith("@/")) {
        return loadPath(new URL("../" + module.slice(2) + ".ts", import.meta.url));
      }
      return require(module);
    });
    return exports;
  }
  return loadPath(new URL("../lib/" + name + ".ts", import.meta.url));
}

test("request guards enforce same origin and byte and media limits", async () => {
  const { isCrossOriginMutation, readBoundedJson } = load("requestGuards");
  const url = "https://app.example.invalid/api/watchlist";
  assert.equal(isCrossOriginMutation(new Request(url, { method: "PUT", headers: { Origin: new URL(url).origin } })), false);
  assert.equal(isCrossOriginMutation(new Request(url, { method: "PUT", headers: { Origin: "https://other.example.invalid" } })), true);
  const loopback = "http://localhost:3000/api/auth/login";
  const directAddress = { Origin: "http://127.0.0.1:3000", Host: "127.0.0.1:3000" };
  assert.equal(isCrossOriginMutation(new Request(loopback, { method: "POST", headers: directAddress })), false);
  assert.equal(isCrossOriginMutation(new Request(loopback, {
    method: "POST", headers: { ...directAddress, "Sec-Fetch-Site": "cross-site" },
  })), true);
  assert.equal(isCrossOriginMutation(new Request(loopback, {
    method: "POST", headers: { ...directAddress, Host: "localhost:3000" },
  })), true);
  assert.equal(isCrossOriginMutation(new Request(url, { method: "GET" })), false);
  const request = body => new Request(url, { method: "POST", body, headers: { "Content-Type": "application/json" } });
  assert.deepEqual(await readBoundedJson(request('{"ok":true}'), 32), { ok: true });
  await assert.rejects(readBoundedJson(request('"ååå"'), 7), { status: 413 });
  await assert.rejects(readBoundedJson(request("{"), 32), { status: 400 });
  await assert.rejects(readBoundedJson(new Request(url, { method: "POST", body: "plain" }), 32), { status: 415 });
});

test("signed session versions are checked against the account version", async t => {
  const { createSessionToken, verifySessionToken } = load("authSession");
  const previous = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "local-only-test-value";
  t.after(() => { if (previous === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = previous; });
  const user = { id: "beddd5dc-99e4-41ca-8cab-49c19a404703", name: "Test", email: "test@example.invalid", sessionVersion: 1 };
  const raw = await createSessionToken(user);
  const session = await verifySessionToken(raw);
  assert.equal(session.version, 1);
  assert.equal(await verifySessionToken(raw + ".extra"), null);
  let version = 1;
  const { readSessionAccount } = load("sessionAccount", {
    "@/lib/adminData": { adminData: async () => [{ session_version: version }] },
  });
  assert.ok(await readSessionAccount(session));
  version = 2;
  assert.equal(await readSessionAccount(session), null);
});

test("sign-in stays compatible with legacy configuration and account storage", async t => {
  const auth = process.env.AUTH_SECRET;
  const cron = process.env.CRON_SECRET;
  delete process.env.AUTH_SECRET;
  process.env.CRON_SECRET = "local-only-legacy-test-value";
  t.after(() => {
    if (auth === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = auth;
    if (cron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = cron;
  });

  const { createOAuthState, verifyOAuthState } = load("googleOAuth");
  assert.equal(verifyOAuthState(createOAuthState()), true);
  const { createSessionToken, verifySessionToken } = load("authSession");
  const account = { id: "beddd5dc-99e4-41ca-8cab-49c19a404703", name: "Test", email: "test@example.invalid", sessionVersion: 0 };
  const session = await verifySessionToken(await createSessionToken(account));
  assert.equal(session.version, 0);

  const { AdminDataError, isMissingSessionVersion } = load("adminData");
  assert.equal(isMissingSessionVersion('{"code":"42703","message":"column app_users.session_version does not exist"}'), true);
  assert.equal(isMissingSessionVersion('{"code":"42703","message":"column app_users.other_column does not exist"}'), false);
  let storageError = new AdminDataError(400, true);
  const { readSessionAccount } = load("sessionAccount", {
    "@/lib/adminData": { AdminDataError, adminData: async (_, { query }) => {
      if (query.select.includes("session_version")) throw storageError;
      return [{ billing_exempt: true }];
    } },
  });
  assert.equal((await readSessionAccount(session)).billing_exempt, true);
  assert.equal(await readSessionAccount({ ...session, version: 1 }), null);
  storageError = new AdminDataError(503, false);
  await assert.rejects(readSessionAccount(session), storageError);
});

test("bulk budgets scale with symbols and auth endpoints keep their own rules", () => {
  const { requestBudget } = load("productRequestBudget", { "@/lib/adminData": {} });
  assert.equal(requestBudget("/api/market/simulation-history", "GET", new URLSearchParams({ symbols: "MSFT,SPY,AAPL" })).weight, 3);
  assert.equal(requestBudget("/api/auth/login", "POST", new URLSearchParams()), null);
  assert.equal(requestBudget("/api/billing/webhook", "POST", new URLSearchParams()), null);
});

test("missing closes and partial moving-average windows cannot produce a rating from those inputs", () => {
  const { stockSignal } = load("stockSignal");
  assert.equal(stockSignal(2, null, "below"), null);
  assert.equal(stockSignal(10, { price: 80, closes: [...Array(48).fill(100), 80] }), "Hold");
  assert.equal(stockSignal(10, { price: 80, closes: [...Array(49).fill(100), 80] }), "Buy");
  assert.equal(stockSignal(10, { price: 80, closes: [...Array(198).fill(100), 80] }, "below"), "Buy");
  assert.equal(stockSignal(10, { price: 80, closes: [...Array(199).fill(100), 80] }, "below"), "Strong Buy");
});

test("live Risk Outlook overrides cached Graph Analysis and watchlist signals together", async () => {
  const overview = { format: 3, ticker: "TE", signal: "Strong Buy", signalCaution: false };
  let rules = new Map([["TE", "force-sell"]]);
  const common = { "@/lib/currentBusinessRisk": { currentRiskSignalRules: async () => rules } };
  const stock = load("../app/api/stock/[ticker]/route", {
    ...common,
    "@/lib/businessRiskHistory": { readBusinessRiskHistory: async () => [{ publishedDate: "2026-12-15", high: true }] },
    "@/lib/stockStore": {
      hasStockStore: () => true,
      readGraphOverview: async () => ({ revision: 1, overview_revision: 1, overview_projection: overview }),
    },
    "@/lib/market": { normalizeTicker: value => value },
    "@/lib/companyData": {},
    "@/lib/watchlistMetrics": {},
    "@/lib/edgar": {},
  });
  const watchlist = load("../app/api/fundamentals/route", {
    ...common,
    "@/lib/companyData": {},
    "@/lib/watchlistStore": { normalizeWatchlist: values => values },
    "@/lib/watchlistMetrics": {
      loadCompactWatchlist: async () => ({ TE: overview, PWR: { signal: "Buy" } }),
    },
  });
  const graphRequest = new Request("http://localhost/api/stock/TE?view=overview");
  const params = { params: Promise.resolve({ ticker: "TE" }) };
  const watchlistRequest = new Request("http://localhost/api/fundamentals?symbols=TE,PWR&view=watchlist&compact");
  const graph = await (await stock.GET(graphRequest, params)).json();
  const { snapshots } = await (await watchlist.GET(watchlistRequest)).json();
  assert.equal(graph.signal, "Sell");
  assert.equal(graph.signalRiskOverride, true);
  assert.deepEqual(graph.businessRiskHistory, [{ publishedDate: "2026-12-15", high: true }]);
  assert.equal(snapshots.TE.signal, graph.signal);
  assert.equal(snapshots.PWR.signal, "Buy");

  rules = new Map([["TE", "cap-at-buy"]]);
  assert.equal((await (await stock.GET(graphRequest, params)).json()).signal, "Buy");
  assert.equal((await (await watchlist.GET(watchlistRequest)).json()).snapshots.TE.signal, "Buy");
  rules = new Map();
  assert.equal((await (await stock.GET(graphRequest, params)).json()).signal, "Strong Buy");
  assert.equal((await (await watchlist.GET(watchlistRequest)).json()).snapshots.TE.signal, "Strong Buy");
});

test("graph history records risk changes on publication dates and preserves older signals", () => {
  const { graphHoverSignal, recentSignalChanges, stockSignalAsOf, stockSignalSeries } = load("signalHistory");
  const inputs = {
    dates: ["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16"],
    closes: [100, 99, 98, 97, 96],
    revenueValues: [],
    revenueEnds: [],
    peDays: [],
    dailyEv: [],
    evQuarters: [],
    businessRiskHistory: [
      { publishedDate: "2026-12-12", high: true },
      { publishedDate: "2026-12-15", high: false },
      { publishedDate: "2026-12-17", high: true },
    ],
  };
  const expected = [null, "Hold", "Sell", "Hold", "Hold"];
  assert.deepEqual(stockSignalSeries(inputs), expected);
  assert.deepEqual(inputs.dates.map((_, index) => stockSignalAsOf(inputs, index)), expected);
  assert.deepEqual(recentSignalChanges(inputs), [
    { date: "2026-12-17", from: "Hold", to: "Sell", reasons: ["Business Model Risk was rated High."] },
    { date: "2026-12-15", from: "Sell", to: "Hold", reasons: ["Business Model Risk was no longer rated High."] },
    { date: "2026-12-12", from: "Hold", to: "Sell", reasons: ["Business Model Risk was rated High."] },
  ]);
  assert.deepEqual(inputs.dates.map((date, index) =>
    graphHoverSignal(inputs, index, date, inputs.businessRiskHistory)?.label ?? null), expected);
  assert.equal(graphHoverSignal(null, 1, inputs.dates[1], inputs.businessRiskHistory), null);
  assert.deepEqual(graphHoverSignal(null, 2, inputs.dates[2], inputs.businessRiskHistory),
    { value: "Sell", label: "Sell", title: "Business Model Risk was rated High for this session" });
});

test("High cyclicality caps and restores Strong Buy on the dated assessments", () => {
  const { recentSignalChanges, stockSignalAsOf } = load("signalHistory");
  const { riskSignalRule } = load("stockSignal");
  assert.equal(riskSignalRule({ cyclicality: "high", cycle_position: "entering_downturn" }), "cap-at-buy");
  assert.equal(riskSignalRule({ cyclicality: "high", cycle_position: "near_trough" }), undefined);
  assert.equal(riskSignalRule({ cyclicality: "med", cycle_position: "near_peak" }), undefined);
  assert.equal(riskSignalRule({ business_model_risk: "high", cyclicality: "high", cycle_position: "near_peak" }), "force-sell");
  const benchmark = Array.from({ length: 61 }, (_, i) =>
    new Date(Date.UTC(2021, i, 2)).toISOString().slice(0, 10));
  const priorDates = Array.from({ length: 200 }, (_, i) =>
    new Date(Date.UTC(2025, 11, 31) - (199 - i) * 86_400_000).toISOString().slice(0, 10));
  const recentDates = ["2026-01-05", "2026-01-06", "2026-01-08"];
  const inputs = {
    dates: [...priorDates, ...recentDates], closes: [...priorDates.map(() => 100), 90, 80, 70],
    revenueEnds: ["2024-09-30", "2025-09-30"], revenueValues: [100, 110],
    revenueAvailable: { "2024-09-30": "2024-10-31", "2025-09-30": "2025-10-31" },
    peDays: [...benchmark.map(date => ({ date, pe: 20 })), ...recentDates.map(date => ({ date, pe: 10 }))],
    evQuarters: benchmark.map(date => ({ date, value: 20 })),
    dailyEv: recentDates.map(date => ({ date, point: { quarter: "2026-01-02", ev_nopat: 10 } })),
    businessRiskHistory: [
      { publishedDate: "2026-01-06", high: false, cycleCap: true },
      { publishedDate: "2026-01-07", high: false },
    ],
  };
  assert.equal(stockSignalAsOf(inputs, 200), "Strong Buy");
  assert.equal(stockSignalAsOf(inputs, 201), "Buy");
  assert.equal(stockSignalAsOf(inputs, 202), "Strong Buy");
  assert.deepEqual(recentSignalChanges(inputs).slice(0, 2).map(({ date, from, to }) => [date, from, to]), [
    ["2026-01-07", "Buy", "Strong Buy"],
    ["2026-01-06", "Strong Buy", "Buy"],
  ]);
});
