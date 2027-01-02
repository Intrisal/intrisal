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

test("a missing event table skips repeated probes without caching anyone's notifications", async () => {
  class AdminDataError extends Error { status = 404; }
  let probes = 0;
  let user = "ONE";
  const route = load("../app/api/alerts/route", {
    "@/lib/market": { displayCompanyName: ticker => ticker },
    "@/lib/auth": { getSession: async () => ({ sub: user }), readSignalAlerts: async () => ({ rules: [] }) },
    "@/lib/watchlistStore": { readUserWatchlist: async account => [account] },
    "@/lib/stockStore": {
      hasStockStore: () => true, readTickerNames: async () => ({}),
      readSignalHistories: async ([ticker]) => ({
        [ticker]: [{ date: new Date().toISOString().slice(0, 10), from: "Hold", to: "Buy" }],
      }),
    },
    "@/lib/adminData": { AdminDataError, adminData: async () => { probes++; throw new AdminDataError(); } },
  });
  assert.equal((await (await route.GET()).json()).notifications[0].ticker, "ONE");
  user = "TWO";
  assert.equal((await (await route.GET()).json()).notifications[0].ticker, "TWO");
  assert.equal(probes, 1);
});

function load(name, overrides = {}) {
  const cache = new Map();
  function loadPath(fileUrl) {
    const key = fileUrl.href;
    if (cache.has(key)) return cache.get(key);
    const require = createRequire(fileUrl);
    const source = readFileSync(fileUrl, "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exports = {};
    cache.set(key, exports);
    new Function("exports", "require", compiled)(exports, (module) => {
      if (Object.hasOwn(overrides, module)) return overrides[module];
      if (module.startsWith("@/")) {
        return loadPath(new URL("../" + module.slice(2) + ".ts", import.meta.url));
      }
      // Static JSON imports use the default export. Plain require calls expect the raw object.
      if (module.endsWith(".json") && source.includes(`from "${module}" with`)) return { default: require(module) };
      return require(module);
    });
    return exports;
  }
  return loadPath(new URL("../lib/" + name + ".ts", import.meta.url));
}

test("price retries fetch only stale symbols and verify the stored close before clearing a gap", async () => {
  const calls = [];
  const volumes = [];
  const saved = new Map([["AAPL", [{ date: "2099-01-01" }]]]);
  let persist = false;
  const route = load("../app/api/cron/prices/route", {
    "@/lib/marketstackUniverse.json": { default: { stocks: ["AAPL"], etfs: [], canadianEtfs: ["VFV"] } },
    "@/lib/monitoredCron": { monitoredCron: (_, run) => run },
    "next/cache": { revalidateTag() {} },
    "@/lib/stockStore": {
      hasStockStore: () => true,
      readRecentPriceRows: async () => saved,
      saveMissingBatchPrices: async rows => {
        if (persist && rows.length) saved.set("VFV", rows);
      },
      saveVolumes: async rows => {
        volumes.push(...rows.map(({ ticker, volume }) => [ticker, volume]));
        throw new Error("Volume storage is unavailable");
      },
      requestStrongBuysRefresh: async () => {},
    },
    "@/lib/marketstack": {
      hasMarketstackKey: () => true, marketstackRequestsPaused: () => false,
      marketstackSymbol: ticker => ticker === "VFV" ? "VFV.TO" : ticker,
      MarketstackQuotaError: class extends Error {},
      fetchBatchLatestEod: async (symbols, date) => {
        calls.push(symbols);
        return { barsByTicker: new Map([["VFV", [{ date, rawClose: 184.65, close: 184.65, volume: 1200 }]]]) };
      },
    },
  });
  const run = async () => (await route.GET(new Request("https://example.org/api/cron/prices/retry"))).json();
  assert.deepEqual((await run()).missingLatestClose, ["VFV"]);
  persist = true;
  assert.deepEqual((await run()).missingLatestClose, []);
  assert.deepEqual((await run()).missingLatestClose, []);
  assert.deepEqual(calls, [["VFV"], ["VFV"], []]);
  // A volume failure must not stop the price refresh.
  assert.deepEqual(volumes, [["VFV", 1200], ["VFV", 1200]]);
});

test("paused price refresh skips Marketstack and missed daily closes recover from the last stored session", async () => {
  const pausedCalls = [];
  const paused = load("../app/api/cron/prices/route", {
    "@/lib/marketstackUniverse.json": { default: { stocks: ["AAPL"], etfs: [], canadianEtfs: ["VFV"] } },
    "@/lib/monitoredCron": { monitoredCron: (_, run) => run },
    "next/cache": { revalidateTag() {} },
    "@/lib/stockStore": {
      hasStockStore: () => true,
      readRecentPriceRows: async () => new Map(),
      saveMissingBatchPrices: async () => {},
      requestStrongBuysRefresh: async () => {},
    },
    "@/lib/marketstack": {
      hasMarketstackKey: () => true, marketstackRequestsPaused: () => true,
      marketstackSymbol: ticker => ticker === "VFV" ? "VFV.TO" : ticker,
      MarketstackQuotaError: class extends Error {},
      fetchBatchLatestEod: async (symbols) => {
        pausedCalls.push(symbols);
        return { barsByTicker: new Map() };
      },
    },
  });
  assert.deepEqual(await (await paused.GET(new Request("https://example.org/api/cron/prices"))).json(), {
    paused: true, updated: 0, valuationsRefreshed: 0,
  });
  assert.deepEqual(pausedCalls, []);

  const lastStored = new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 10);
  const recoveryCalls = [];
  const saved = new Map([["AAPL", [{ date: lastStored }]], ["VFV", [{ date: lastStored }]]]);
  const route = load("../app/api/cron/prices/route", {
    "@/lib/marketstackUniverse.json": { default: { stocks: ["AAPL"], etfs: [], canadianEtfs: ["VFV"] } },
    "@/lib/monitoredCron": { monitoredCron: (_, run) => run },
    "next/cache": { revalidateTag() {} },
    "@/lib/stockStore": {
      hasStockStore: () => true,
      readRecentPriceRows: async () => saved,
      saveMissingBatchPrices: async () => {},
      requestStrongBuysRefresh: async () => {},
    },
    "@/lib/marketstack": {
      hasMarketstackKey: () => true, marketstackRequestsPaused: () => false,
      marketstackSymbol: ticker => ticker === "VFV" ? "VFV.TO" : ticker,
      MarketstackQuotaError: class extends Error {},
      fetchBatchLatestEod: async (symbols, dateFrom, dateTo) => {
        recoveryCalls.push({ symbols, dateFrom, dateTo });
        return { barsByTicker: new Map() };
      },
    },
  });
  await route.GET(new Request("https://example.org/api/cron/prices"));
  assert.equal(recoveryCalls.length, 1);
  assert.deepEqual(recoveryCalls[0].symbols.sort(), ["AAPL", "VFV"]);
  assert.equal(recoveryCalls[0].dateFrom, lastStored);
});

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

test("Google signup starts only after explicit consent, carries the signed version and creates no account on sign-in alone", async t => {
  const { TERMS_VERSION } = load("legal");
  const oauth = load("googleOAuth", {
    "@/lib/authSecret": { authSecretOrEmpty: () => "test-oauth-signing-secret" },
  });
  const state = oauth.createOAuthState(TERMS_VERSION);
  assert.equal(oauth.oauthAcceptedTermsVersion(state), TERMS_VERSION);
  assert.equal(oauth.oauthAcceptedTermsVersion(oauth.createOAuthState()), undefined);
  assert.equal(oauth.oauthAcceptedTermsVersion(state.replace(TERMS_VERSION, "2020-01-01")), undefined);
  assert.equal(oauth.verifyOAuthState(state + ".extra"), false);

  const googleRoute = load("../app/api/auth/google/route", {
    "@/lib/authRateLimit": { clientIp: () => "local", checkRateLimit: async () => ({ ok: true }) },
    "@/lib/googleOAuth": {
      ...oauth,
      appOrigin: () => "http://localhost:3000",
      googleOAuthConfigured: () => true,
      googleAuthorizeUrl: (value, options) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ state: value, prompt: options?.prompt ?? "" })}`,
    },
  });
  const start = version => new Request("http://localhost:3000/api/auth/google", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", origin: "http://localhost:3000", host: "localhost:3000" },
    body: new URLSearchParams({ acceptedTermsVersion: version }),
  });
  assert.equal(new URL((await googleRoute.POST(start(""))).headers.get("location")).pathname, "/signup");
  assert.equal(new URL((await googleRoute.POST(start("2020-01-01"))).headers.get("location")).pathname, "/signup");
  const redirect = await googleRoute.POST(start(TERMS_VERSION));
  assert.equal(redirect.status, 303);
  const authorize = new URL(redirect.headers.get("location"));
  assert.equal(authorize.hostname, "accounts.google.com");
  assert.equal(oauth.oauthAcceptedTermsVersion(authorize.searchParams.get("state")), TERMS_VERSION);

  const originalFetch = globalThis.fetch;
  const env = { SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY };
  process.env.SUPABASE_URL = "https://example.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-key";
  let existing = null;
  let inserts = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).hostname, "example.invalid");
    if (options.method === "POST") {
      inserts++;
      const body = JSON.parse(options.body);
      assert.equal(body.terms_version, TERMS_VERSION);
      existing = { ...body, id: "test-account", created_at: new Date().toISOString(), session_version: 0 };
      return Response.json([existing]);
    }
    return Response.json(existing ? [existing] : []);
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  const { upsertGoogleUser, GoogleSignupConsentRequired } = load("auth", {
    "@/lib/authSecret": { authSecretOrEmpty: () => "test-oauth-signing-secret" },
  });
  const profile = { sub: "test-google", email: "test@example.invalid", name: "Test", email_verified: true };
  await assert.rejects(upsertGoogleUser(profile), GoogleSignupConsentRequired);
  assert.equal(inserts, 0);
  assert.equal((await upsertGoogleUser(profile, TERMS_VERSION)).created, true);
  assert.equal((await upsertGoogleUser(profile)).created, false);
  assert.equal(inserts, 1);
});

test("email signup reports all missing required fields together before creating an account", async () => {
  const { validateSignupFields } = load("authOptions");
  const { TERMS_VERSION } = load("legal");
  assert.deepEqual(Object.keys(validateSignupFields({ name: " ", email: "", password: "", hearAbout: "" })),
    ["name", "email", "password", "hearAbout"]);
  assert.deepEqual(Object.keys(validateSignupFields({ name: "Test", hearAbout: "social_media" })), ["email", "password"]);
  assert.deepEqual(Object.keys(validateSignupFields({ name: "Test", email: "test@example.invalid", password: "password123", hearAbout: "other", hearAboutOther: " " })), ["hearAboutOther"]);
  let created = false;
  const signup = load("../app/api/auth/signup/route", {
    "@/lib/auth": { createUser: async () => { created = true; } },
    "@/lib/billing": {},
    "@/lib/mail": {},
    "@/lib/authRateLimit": { clientIp: () => "local", SIGNUP_LIMIT: { limit: 5, windowMs: 1000 }, checkRateLimit: async () => ({ ok: true }) },
  });
  const response = await signup.POST(new Request("http://localhost/api/auth/signup", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test", hearAbout: "social_media", acceptedTermsVersion: TERMS_VERSION }),
  }));
  assert.equal(response.status, 400);
  const result = await response.json();
  assert.deepEqual(result.errors, ["Email is required.", "Password is required."]);
  assert.equal(result.error, "Please provide your email address and password.");
  assert.equal(created, false);
});

test("bulk budgets scale with symbols and auth endpoints keep their own rules", () => {
  const { requestBudget } = load("productRequestBudget", { "@/lib/adminData": {} });
  assert.equal(requestBudget("/api/market/simulation-history", "GET", new URLSearchParams({ symbols: "MSFT,SPY,AAPL" })).weight, 3);
  assert.equal(requestBudget("/api/auth/login", "POST", new URLSearchParams()), null);
  assert.equal(requestBudget("/api/billing/webhook", "POST", new URLSearchParams()), null);
  assert.equal(requestBudget("/api/holdings/vault", "GET", new URLSearchParams()).group, "search");
  assert.equal(requestBudget("/api/auth/onboarding", "POST", new URLSearchParams()).group, "mutations");
  assert.equal(requestBudget("/api/auth/me", "GET", new URLSearchParams()).limit, 240);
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
    "@/lib/thirteenF/catalog": { isHoldingSymbol: () => false },
    "@/lib/businessRiskHistory": { readTickerRisk: async ticker => ({
      history: [{ publishedDate: "2026-12-15", high: true }], rule: rules.get(ticker),
      availability: { businessRisk: true, cyclicality: false },
    }) },
    "@/lib/stockStore": {
      hasStockStore: () => true,
      readGraphOverview: async ticker => ({ revision: 1, overview_revision: 1,
        rating: ticker === "MU" ? { signal: "Buy", caution: true, overallValuation: null, signalInputs: [10, true, false, null, null] } : undefined,
        overview_projection: {
        ...overview, ticker, isFund: ticker === "VOO",
      } }),
      hasCompanyKpis: async ticker => ticker === "TE",
      readRecentPriceHistory: async () => ({ dates: Array(200).fill(""), closes: [...Array(199).fill(100), 80] }),
    },
    "@/lib/market": { normalizeTicker: value => value, isDisplayQuarantinedTicker: () => false, isKnownFund: ticker => ticker === "VOO" },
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
  assert.equal(graph.hasAdvancedKpis, true);
  const { snapshots } = await (await watchlist.GET(watchlistRequest)).json();
  assert.equal(graph.signal, "Sell");
  assert.equal(graph.signalRiskOverride, true);
  const mu = await (await stock.GET(new Request("http://localhost/api/stock/MU?view=overview"),
    { params: Promise.resolve({ ticker: "MU" }) })).json();
  assert.equal(mu.signal, "Buy");
  assert.deepEqual(mu.signalFactors, {
    averages: true, valuation: false, roic: false, revenue: true, businessRisk: true, cyclicality: false,
  });
  assert.deepEqual(graph.businessRiskHistory, [{ publishedDate: "2026-12-15", high: true }]);
  assert.equal(snapshots.TE.signal, graph.signal);
  assert.equal(snapshots.PWR.signal, "Buy");
  rules.set("VOO", "force-sell");
  const fund = await (await stock.GET(new Request("http://localhost/api/stock/VOO?view=overview"),
    { params: Promise.resolve({ ticker: "VOO" }) })).json();
  assert.equal(fund.signal, "Strong Buy");
  assert.equal(fund.businessRiskHistory, undefined);

  rules = new Map([["TE", "cap-at-buy"]]);
  assert.equal((await (await stock.GET(graphRequest, params)).json()).signal, "Buy");
  assert.equal((await (await watchlist.GET(watchlistRequest)).json()).snapshots.TE.signal, "Buy");
  rules = new Map();
  assert.equal((await (await stock.GET(graphRequest, params)).json()).signal, "Strong Buy");
  assert.equal((await (await watchlist.GET(watchlistRequest)).json()).snapshots.TE.signal, "Strong Buy");
});

test("a new revenue filing retires stale ROIC on the next session", () => {
  const { stockSignalAsOf, stockSignalSeries } = load("signalHistory");
  const dates = Array.from({ length: 52 }, (_, day) =>
    new Date(Date.UTC(2026, 6, day + 1)).toISOString().slice(0, 10));
  const inputs = {
    dates, closes: dates.map((_, i) => 200 - i),
    revenueEnds: ["2026-03-31", "2026-06-30"], revenueValues: [100, 115],
    revenueAvailable: { "2026-03-31": "2026-05-01", "2026-06-30": dates[49] },
    roicHistory: [
      { end: "2026-03-31", available: "2026-05-01", value: 6 },
      { end: "2026-06-30", available: dates[50], value: 7 },
    ],
    peDays: [], dailyEv: [], evQuarters: [],
  };
  const expected = ["Hold", "Buy", "Hold"];
  assert.deepEqual(stockSignalSeries(inputs).slice(-3), expected);
  assert.deepEqual([49, 50, 51].map(day => stockSignalAsOf(inputs, day)), expected);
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

test("weekly digest recovers dated reasons and includes effective Risk Outlook changes", async () => {
  const date = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const older = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
  const before = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const smaChange = { date, from: "Buy", to: "Hold" };
  const capChange = { date: older, from: "Strong Buy", to: "Buy" };
  const riskChange = { date, from: "Buy", to: "Sell", reasons: ["Business Model Risk was rated High."] };
  const recordedChange = { ...smaChange, reasons: ["The stock moved above its 50-day moving average."] };
  const { buildWatchlistDigest, digestSignalChanges } = load("watchlistDigest", {
    "next/cache": { unstable_cache: fn => fn },
    "@/lib/market": { displayCompanyName: ticker => ticker, isKnownFund: () => false },
    "@/lib/buildSignalHistory": { computeSignalHistory: async ticker =>
      ticker === "MU" ? [recordedChange] : ticker === "RISK" ? [riskChange] : [] },
    "@/lib/businessRiskHistory": { readBusinessRiskHistory: async ticker =>
      ticker === "MU" ? [{ publishedDate: before, high: false, cycleCap: true }]
        : ticker === "RISK" ? [{ publishedDate: date, high: true }] : [] },
    "@/lib/stockStore": {
      hasStockStore: () => true,
      readTickerNames: async () => ({}),
      isStoredFund: () => false,
      readTickerIdentities: async () => [],
      readCurrentStockRatings: async () => [
        { ticker: "REC", rating: { signal: "Hold", recentSignalChanges: [recordedChange] } },
      ],
      readSignalHistoryRows: async () => [
        { ticker: "MU", changes: [smaChange, capChange], computed_at: new Date().toISOString() },
        { ticker: "REC", changes: [smaChange], computed_at: new Date().toISOString() },
        { ticker: "RISK", changes: [], computed_at: new Date().toISOString() },
      ],
    },
  });
  const digest = await buildWatchlistDigest(["MU", "REC", "RISK"]);
  assert.deepEqual(digest.changes.map(({ ticker, from, to, reasons }) => ({ ticker, from, to, reasons })), [
    { ticker: "MU", from: "Buy", to: "Hold", reasons: ["The stock moved above a moving average."] },
    { ticker: "REC", from: "Buy", to: "Hold", reasons: ["The stock moved above a moving average."] },
    { ticker: "RISK", from: "Buy", to: "Sell", reasons: ["Business Model Risk was rated High."] },
  ]);
  assert.equal(digestSignalChanges([smaChange], [], [{ ...recordedChange, from: "Strong Buy" }], [], older)[0].reasons, undefined);
});

test("Graph hover uses the current rating for the displayed close across stocks and ETFs", () => {
  const { graphHoverSignal } = load("signalHistory");
  const dates = Array.from({ length: 201 }, (_, index) =>
    new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10));
  const inputs = {
    dates, closes: [...Array(199).fill(100), 90, 80],
    revenueValues: [], revenueEnds: [], peDays: [], dailyEv: [], evQuarters: [],
  };
  const date = dates[200];
  for (const isFund of [false, true]) {
    const series = { ...inputs, isFund };
    const historical = isFund ? "Strong Buy" : "Buy";
    for (const signal of ["Hold", "Buy", "Strong Buy", "Sell"]) {
      const current = { date, signal };
      assert.equal(graphHoverSignal(series, 200, date, undefined, current)?.value, signal);
      assert.equal(graphHoverSignal(series, 199, dates[199], undefined, current)?.value, historical);
    }
    assert.equal(graphHoverSignal(series, 200, date, undefined, { date, signal: null }), null);
    assert.equal(graphHoverSignal(series, 200, date, undefined, {
      date: "2026-12-31", signal: "Hold",
    })?.value, historical);
  }
  assert.equal(graphHoverSignal(null, 200, date, undefined, { date, signal: "Hold" })?.value, "Hold");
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
    revenueEnds: ["2024-09-30", "2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30"],
    revenueValues: [100, 102, 104, 107, 110],
    revenueAvailable: { "2024-09-30": "2024-10-31", "2025-09-30": "2025-10-31" },
    peDays: [...benchmark.map(date => ({ date, pe: 20 })), ...recentDates.map(date => ({ date, pe: 10 }))],
    evQuarters: benchmark.map(date => ({ date, value: 20 })),
    dailyEv: [...benchmark.map(date => ({ date, point: { quarter: date, ev_nopat: 20 } })),
      ...recentDates.map(date => ({ date, point: { quarter: "2026-01-02", ev_nopat: 10 } }))],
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

test("Fundamental first response includes the release and replaces it when the formal quarter loads", async () => {
  const prior = "2026-08-02";
  const current = "2026-11-01";
  const release = { periodEnd: current, currency: "USD", revenue: 35_442_000_000 };
  let reported = prior;
  let formalAccession = null;
  let waitingForFacts = false;
  const { getFundamentalSnapshot } = load("fundamentalSnapshot", {
    "next/cache": { unstable_cache: fn => fn, revalidateTag() {} },
    "@/lib/companyData": {
      getCompanySnapshot: async () => ({ sources: { fundamentals: "edgar" }, filingDates: { revenue: [reported] } }),
      refreshCompanyFilings: async () => {
        if (waitingForFacts) throw new Error("Company Facts pending");
        reported = current;
        return "updated";
      },
    },
    "@/lib/preliminaryEarnings": { readPreliminaryEarnings: async () => ({ release, formalAccession }) },
    "@/lib/stockStore": { readFundamentalProjection: async () => ({ latest_period: reported, charts: { roic: { ends: [reported] } } }) },
  });

  const preliminary = await getFundamentalSnapshot("AVGO", false);
  assert.equal(preliminary.preliminaryEarnings, release);
  assert.deepEqual(preliminary.projectedFundamentals.charts.roic.ends, [prior]);

  formalAccession = "0001730168-26-000090";
  waitingForFacts = true;
  const pending = await getFundamentalSnapshot("AVGO", false);
  assert.equal(pending.preliminaryEarnings, release);
  assert.deepEqual(pending.projectedFundamentals.charts.roic.ends, [prior]);

  waitingForFacts = false;
  const formal = await getFundamentalSnapshot("AVGO", false);
  assert.equal(formal.preliminaryEarnings, null);
  assert.deepEqual(formal.filingDates.revenue, [current]);
  assert.deepEqual(formal.projectedFundamentals.charts.roic.ends, [current]);
});

test("SEC releases for week-based retailers use consolidated revenue, including membership fees", () => {
  const { parsePreliminaryEarnings } = load("preliminaryEarnings", {
    "next/cache": { unstable_cache: fn => fn },
    "@/lib/edgar": {},
    "../data/preliminary-earnings.json": {},
  });
  const statement = `<h2>Condensed Consolidated Statements of Income (dollars in millions, except per share data)</h2>
    <table><tr><td>12 Weeks Ended</td></tr><tr><td>November 22, 2026</td><td>November 23, 2025</td></tr>
    <tr><td>Net sales</td><td>$</td><td>74,355</td><td>65,978</td></tr>
    <tr><td>Membership fees</td><td>1,412</td><td>1,329</td></tr>
    <tr><td>Total revenue</td><td>75,767</td><td>67,307</td></tr>
    <tr><td>Operating income</td><td>2,920</td><td>2,463</td></tr>
    <tr><td>Net income</td><td>$</td><td>2,514</td><td>2,001</td></tr>
    <tr><td>Net income per common share</td></tr>
    <tr><td>Basic</td><td>5.66</td><td>4.51</td></tr>
    <tr><td>Diluted</td><td>5.66</td><td>4.50</td></tr></table>`;
  const released = parsePreliminaryEarnings(statement, "https://www.sec.gov/example", "2026-12-10", "USD");
  assert.equal(released?.periodEnd, "2026-11-22");
  for (const date of ["11&#47;22&#47;2026", "November 22, (In thousands, except per share data) 2026"]) {
    const numeric = statement.replace("November 22, 2026", date);
    assert.equal(parsePreliminaryEarnings(numeric, "", "2026-12-10", "USD")?.periodEnd, "2026-11-22");
  }
  assert.equal(released.revenue, 75_767_000_000);
  assert.equal(released.dilutedEps, 5.66);
  assert.equal(released.operatingIncome, 2_920_000_000);
  assert.equal(parsePreliminaryEarnings(statement.replace("12 Weeks Ended", "52 Weeks Ended"), "", "2026-12-10", "USD"), null);
});

test("Inline XBRL fallback uses consolidated facts from the filing issuer and rejects conflicting values", () => {
  const { mergeInlineFilingFacts } = load("inlineFilingFacts");
  const context = (id, issuer, segment = "") => `<xbrli:context id="${id}"><xbrli:entity>
    <xbrli:identifier>${issuer}</xbrli:identifier>${segment}</xbrli:entity>
    <xbrli:period><xbrli:startDate>2026-07-01</xbrli:startDate><xbrli:endDate>2026-09-30</xbrli:endDate></xbrli:period></xbrli:context>`;
  const item = (name, contextRef, content, sign = "") =>
    `<ix:nonFraction name="us-gaap:${name}" contextRef="${contextRef}" unitRef="USD" format="ixt:num-dot-decimal" scale="6" ${sign}>${content}</ix:nonFraction>`;
  const html = `
    ${context("consolidated", 123)}
    ${context("segment", 123, "<xbrli:segment><xbrldi:explicitMember>Segment</xbrldi:explicitMember></xbrli:segment>")}
    ${context("subsidiary", 456)}
    <xbrli:unit id="USD"><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unit>
    ${item("Revenues", "consolidated", "1,250")}
    ${item("Revenues", "segment", "700")}
    ${item("Revenues", "subsidiary", "500")}
    ${item("NetIncomeLoss", "consolidated", "30", 'sign="-"')}
    ${item("Assets", "consolidated", "200").replace(' format="ixt:num-dot-decimal"', "")}
    ${item("OperatingIncomeLoss", "consolidated", "12")}
    ${item("OperatingIncomeLoss", "consolidated", "13")}
  `;
  const facts = mergeInlineFilingFacts({ cik: 123 }, html, {
    cik: 123, accession: "0000000123-26-000100", periodEnd: "2026-09-30", filed: "2026-11-05", form: "10-Q",
  });
  const concepts = facts.facts["us-gaap"];
  assert.deepEqual(concepts.Revenues.units.USD.map(point => point.val), [1_250_000_000]);
  assert.equal(concepts.NetIncomeLoss.units.USD[0].val, -30_000_000);
  assert.equal(concepts.Assets.units.USD[0].val, 200_000_000);
  assert.equal(concepts.OperatingIncomeLoss, undefined);
});

test("adjusted EPS refresh recovers missing Company Facts EPS from the filed report", async () => {
  const filings = [
    { accession: "0000000123-26-000100", date: "2026-09-30", filed: "2026-11-05", document: "report.htm", form: "10-Q" },
    { accession: "0000000123-26-000090", date: "2026-06-30", filed: "2026-08-05", document: "prior.htm", form: "10-Q" },
  ];
  const facts = { cik: 123, facts: { "us-gaap": { EarningsPerShareDiluted: {
    units: { "USD/shares": [{ accn: filings[1].accession, start: "2026-04-01", end: filings[1].date, val: 1.5 }] },
  } } } };
  const opened = [];
  const { loadAdjustedEpsFilingFacts } = load("adjustedPe", {
    "@/lib/valuationCache": { cacheStockValuation: (_, fn) => fn },
    "@/lib/asmlAdjustedEps": {},
    "@/lib/fundamentalsFx": {},
    "@/lib/stockStore": {},
    "@/lib/valuationReview": {},
    "@/lib/edgar": {
      CONTINUING_EPS_TICKERS: new Set(),
      EPS_SHARE_CLASSES: {},
      loadCompanyFacts: async () => facts,
      secFetch: async url => {
        opened.push(url);
        return new Response(`<xbrli:context id="parent"><xbrli:entity><xbrli:identifier>123</xbrli:identifier></xbrli:entity>
          <xbrli:period><xbrli:startDate>2026-07-01</xbrli:startDate><xbrli:endDate>2026-09-30</xbrli:endDate></xbrli:period></xbrli:context>
          <xbrli:unit id="eps"><xbrli:divide><xbrli:unitNumerator><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unitNumerator>
          <xbrli:unitDenominator><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unitDenominator></xbrli:divide></xbrli:unit>
          <ix:nonFraction name="us-gaap:EarningsPerShareDiluted" contextRef="parent" unitRef="eps" format="ixt:num-dot-decimal" scale="0">2.28</ix:nonFraction>`);
      },
    },
  });
  const result = await loadAdjustedEpsFilingFacts(123, filings, new Set([filings[0].accession]));
  assert.equal(opened.length, 1);
  assert.ok(opened[0].endsWith("/report.htm"));
  assert.deepEqual(result.facts["us-gaap"].EarningsPerShareDiluted.units["USD/shares"].map(point => point.val), [1.5, 2.28]);
});

test("diluted EPS applies a verified split once across repeated filing comparisons", () => {
  const { splitAdjustedEps } = load("edgar", {
    "@/lib/market": {}, fs: {}, path: { default: { join: (...parts) => parts.join("/") } },
  });
  const period = { start: "2014-10-01", end: "2014-12-31" };
  const facts = { cik: "0001324404", facts: { "us-gaap": {
    StockholdersEquityNoteStockSplitConversionRatio1: { units: { pure: [{ end: "2015-06-17", val: 5 }] } },
  } } };
  const result = splitAdjustedEps(facts, [
    { ...period, filed: "2015-02-20", val: 7.5 },
    { ...period, filed: "2015-08-06", val: 1.5 },
    { ...period, filed: "2016-02-25", val: 7.5 },
  ]);
  assert.equal(result.basis, "5");
  assert.deepEqual(result.points.map(point => point.val), [1.5, 1.5, 1.5]);
});

test("revenue derives Q4 only from quarters that reconcile to the filed nine-month total", async () => {
  const { fetchEdgarFundamentals } = load("edgar", {
    "@/lib/market": {}, fs: {}, path: { default: { join: (...parts) => parts.join("/") } },
  });
  const usd = [10, 11, 12].map((val, i) => ({
    start: ["2024-01-01", "2024-04-01", "2024-07-01"][i],
    end: ["2024-03-31", "2024-06-30", "2024-09-30"][i],
    filed: "2024-11-01", val: val * 1e9,
  }));
  const nineMonths = { start: "2024-01-01", end: "2024-09-30", filed: "2024-11-01", val: 33e9 };
  usd.push(nineMonths, { start: "2024-01-01", end: "2024-12-31", filed: "2025-02-01", val: 48e9 });
  const facts = { cik: 123, facts: { "us-gaap": { Revenues: { units: { USD: usd } } } } };
  const read = () => fetchEdgarFundamentals("EXAMPLE", false, { cik: facts.cik, facts });
  assert.deepEqual((await read()).revenue.values, [10, 11, 12, 15]);
  nineMonths.val = 40e9;
  assert.deepEqual((await read()).revenue.values, [10, 11, 12]);
});

test("class-specific filed EPS preserves the quoted share class and leading decimals", () => {
  const { mergeInlineFilingFacts } = load("inlineFilingFacts");
  const filing = { cik: 123, accession: "0000000123-26-000100", periodEnd: "2026-09-30", filed: "2026-11-05", form: "10-Q" };
  const context = (id, member) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier>123</xbrli:identifier>
    ${member ? `<xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementClassOfStockAxis">${member}</xbrldi:explicitMember></xbrli:segment>` : ""}
    </xbrli:entity><xbrli:period><xbrli:startDate>2026-07-01</xbrli:startDate><xbrli:endDate>2026-09-30</xbrli:endDate></xbrli:period></xbrli:context>`;
  const html = `${context("all", "")}${context("a", "us-gaap:CommonClassAMember")}${context("b", "us-gaap:CommonClassBMember")}
    <xbrli:unit id="eps"><xbrli:divide><xbrli:unitNumerator><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unitNumerator><xbrli:unitDenominator><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unitDenominator></xbrli:divide></xbrli:unit>
    ${[["all", "1.25"], ["a", ".75"], ["b", "2.50"]].map(([ref, value]) => `<ix:nonFraction name="us-gaap:EarningsPerShareDiluted" contextRef="${ref}" unitRef="eps" format="ixt:num-dot-decimal">${value}</ix:nonFraction>`).join("")}`;
  const facts = mergeInlineFilingFacts({ cik: 123 }, html, filing, undefined, "us-gaap:CommonClassAMember");
  assert.equal(facts.facts["us-gaap"].EarningsPerShareDiluted.units["USD/shares"][0].val, 0.75);
});

test("foreign filed EPS uses the depositary share ratio and reporting-period exchange rate", async () => {
  const { listedShareAdjustedEps } = load("adjustedPe", {
    "@/lib/valuationCache": { cacheStockValuation: (_, fn) => fn },
    "@/lib/asmlAdjustedEps": {}, "@/lib/stockStore": {}, "@/lib/valuationReview": {}, "@/lib/edgar": {},
    "@/lib/fundamentalsFx": { loadUsdFlowRates: async currency => {
      assert.equal(currency, "GBP");
      return (_, months = 3) => months === 12 ? 1.25 : 1.2;
    } },
  });
  const quarter = "2025-12-31";
  const record = { ticker: "BCS", source_quarter: quarter, ttm_quarter: quarter,
    reported_quarter_eps: null, adjusted_quarter_eps: null, reported_ttm_eps: 0.4, adjusted_ttm_eps: 0.4,
    inputs: { annual: true } };
  const [sterling] = await listedShareAdjustedEps("BCS", [record]);
  assert.equal(sterling.adjusted_ttm_eps, 2);
  assert.equal(sterling.adjusted_quarter_eps, null);
  assert.equal(sterling.inputs.currency, "GBP");
  assert.match(sterling.inputs.adjustmentSource, /sec\.gov/);
  const [dollars] = await listedShareAdjustedEps("BHP", [{ ...record, ticker: "BHP" }]);
  assert.equal(dollars.adjusted_ttm_eps, 0.8);
});

test("The live SEC feed accepts filings by acceptance time and rejects invalid feed responses", () => {
  const { parseCurrentFilings } = load("currentSecFilings", { "@/lib/edgar": {} });
  const entry = (cik, accession, time) => `<entry>
    <link href="https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll("-", "")}/${accession}-index.htm"/>
    <updated>${time}</updated><category term="10-Q"/>
    </entry>`;
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
    ${entry(909832, "0000909832-26-000181", "2026-12-15T16:10:00-05:00")}
    ${entry(1730168, "0001730168-26-000089", "2026-12-10T16:10:00-05:00")}
    </feed>`;
  assert.deepEqual(parseCurrentFilings(xml, Date.parse("2026-12-15T21:00:00Z")), [{
    cik: 909832, accession: "0000909832-26-000181", form: "10-Q", published: Date.parse("2026-12-15T21:10:00Z"),
  }]);
  assert.throws(() => parseCurrentFilings("<html>Request unavailable</html>", 0));
});

test("Fiscal-year ratios use filed totals and only accept late cover shares from the matching 10-K", async () => {
  const { loadFundamentalRatios } = load("edgar", {
    "@/lib/market": {}, fs: {}, path: { default: { join: (...parts) => parts.join("/") } },
    "../data/shares-outstanding.json": { default: {} },
    "@/lib/valuationReview": { priceSplits: () => [], sharesOnPriceBasis: ({ balances }) => ({
      shares: new Map(Object.entries(balances).map(([date, value]) => [date, value.shares])), factorAfter: () => 1,
    }) },
  });
  const ends = ["2022-12-31", "2023-03-31", "2023-06-30", "2023-09-30", "2023-12-31"];
  const report = { form: "10-K", accn: "annual", filed: "2024-03-01" };
  const cover = { ...report, end: "2024-02-22", val: 123000000 };
  const usd = records => ({ units: { USD: records } });
  const starts = ["2023-01-01", "2023-04-01", "2023-07-01", "2023-10-01"];
  const flow = val => usd(ends.slice(1).map((end, i) => ({ end, start: starts[i], val })));
  const facts = { cik: 1, facts: {
    dei: { EntityCommonStockSharesOutstanding: { units: { shares: [cover] } } },
    "us-gaap": {
      Assets: usd([ends[4], ends[0]].map(end => ({ ...report, end, val: 300 }))),
      StockholdersEquity: usd(ends.map(end => ({ end, val: 100 }))),
      CashAndCashEquivalentsAtCarryingValue: usd(ends.map(end => ({ end, val: 10 }))),
      LongTermDebtAndCapitalLeaseObligations: usd(ends.map(end => ({ end, val: 100 }))),
      LongTermDebtCurrent: usd(ends.map(end => ({ end, val: 10 }))),
      OperatingIncomeLoss: flow(10), IncomeTaxExpenseBenefit: flow(2),
      IncomeLossFromContinuingOperationsBeforeIncomeTaxes: flow(10),
      PaymentsToAcquirePropertyPlantAndEquipment: usd([{ start: "2023-01-01", end: ends[4], val: 40 }]),
    },
  } };
  const run = (quarterly, balances) => loadFundamentalRatios("TEST", "USD", true, false,
    { dates: [ends[0], report.filed], rawCloses: [20, 22] }, quarterly, false, true, 0, facts,
    { ends, values: ends.map(() => 1e-7) }, balances);
  const annual = await run(false);
  assert.deepEqual(annual.capexIntensity.values, [10]);
  // Closing capital retains 2% of $400 sales. Opening revenue is unavailable.
  assert.deepEqual(annual.roic.values, [32 / 204 * 100]);
  assert.deepEqual(annual.sharesOutstanding, { ends: [ends[4]], values: [0.123] });
  cover.accn = "different";
  const quarter = await run(true);
  assert.deepEqual(quarter.capexIntensity.ends, []);
  assert.deepEqual(quarter.sharesOutstanding.ends, []);

  const tags = facts.facts["us-gaap"];
  tags.LongTermDebt = usd(ends.map(end => ({ end, val: 1 })));
  assert.deepEqual((await run(false)).roic.values, [32 / 204 * 100]);

  delete tags.LongTermDebt;
  delete tags.LongTermDebtAndCapitalLeaseObligations;
  delete tags.LongTermDebtCurrent;
  const debtFree = Object.fromEntries(ends.map(end => [end, { debt: 0, debtStatus: "confirmed_zero" }]));
  assert.deepEqual((await run(false)).roic.values, []);
  assert.deepEqual((await run(false, debtFree)).roic.values, [32 / 94 * 100]);
});

test("Annual EDGAR backfills keep annual history and require comparable same-currency totals", () => {
  const { extendAnnualFundamentals } = load("edgar", { "@/lib/market": {}, "@/lib/valuationReview": {}, fs: {}, path: { default: { join: (...parts) => parts.join("/") } } });
  const empty = { ends: [], values: [] };
  const prev = {
    cik: 123, reportingCurrency: "USD", periodFrequency: "annual",
    revenue: { ends: ["2025-06-30"], values: [51.262] },
    operatingIncome: empty, freeCashFlow: empty, tax: empty, pretax: empty,
  };
  const ref = { accession: "0000000123-26-000100", periodEnd: "2026-06-30", form: "20-F" };
  const prior = { accn: ref.accession, start: "2024-07-01", end: "2025-06-30", val: 51_262_000_000 };
  const next = { accn: ref.accession, start: "2025-07-01", end: "2026-06-30", val: 58_760_000_000 };
  function facts(currency, points) {
    return { cik: 123, facts: { "ifrs-full": { Revenue: { units: { [currency]: points } } } } };
  }
  const annual = extendAnnualFundamentals(prev, facts("USD", [prior, next]), ref);
  assert.deepEqual(annual.revenue.values, [51.262, 58.76]);
  assert.equal(annual.periodFrequency, "annual");
  const alt = cik => ({ cik, facts: { "ifrs-full": { RevenueFromContractsWithCustomers: { units: { USD: [prior, next] } } } } });
  assert.equal(extendAnnualFundamentals(prev, alt(prev.cik), ref), null);
  assert.deepEqual(extendAnnualFundamentals({ ...prev, cik: 929869 }, alt(929869), ref).revenue.values, [51.262, 58.76]);
  assert.equal(extendAnnualFundamentals(prev, facts("EUR", [prior, next]), ref), null);
  assert.equal(extendAnnualFundamentals(prev, facts("USD", [{ ...prior, val: 40_000_000_000 }, next]), ref), null);
  assert.equal(extendAnnualFundamentals(prev, facts("USD", [prior, { ...next, start: "2026-04-01" }]), ref), null);
});

test("quarterly releases separate diluted EPS, share counts, revenue and cash flows", () => {
  const { parsePreliminaryEarnings } = load("preliminaryEarnings", {
    "next/cache": { unstable_cache: fn => fn },
    "@/lib/edgar": {},
    "../data/preliminary-earnings.json": {},
  });
  const row = (key, value) => "<tr><td>" + key + "</td><td>" + value + "</td></tr>";
  const header = row("Three Months Ended", "November 27, 2026");
  const income = "Consolidated Statements of Income (in millions)<table>" + header +
    row("Subscription", "$6,675") + row("Total revenue", "$6,866") + row("Subscription", "681") +
    row("Gross profit", "6053") + row("Net income", "1865") + row("Diluted net income per share", "4.80") +
    row("Weighted average shares", "") + row("Diluted", "388") + "</table>";
  const cash = "Consolidated Statements of Cash Flows (in millions)<table>" + header +
    row("Net cash provided by operating activities", "2,802") + row("Purchases of property and equipment", "(50)") + "</table>";
  const parse = html => parsePreliminaryEarnings(html, "", "2026-12-09", "USD");
  const result = parse(income + cash);
  assert.equal(result.dilutedEps, 4.8);
  assert.equal(result.fcf, 2752000000);
  assert.equal(result.metrics["Subscription Revenue"], 6675000000);
  assert.equal(result.grossProfit, 6053000000);
  assert.equal(parse(income.replace("Diluted net income per share", "Basic net income per share")).dilutedEps, undefined);
  assert.equal(parse(income + cash.replace("Three Months", "Nine Months")).fcf, undefined);
  assert.equal(parse(income + cash.replace("November 27", "November 26")).fcf, undefined);
});

test("year-end release ROIC requires comparable capital and distinguishes average basic shares", () => {
  const { parsePreliminaryEarnings } = load("preliminaryEarnings", {
    "next/cache": { unstable_cache: fn => fn },
    "@/lib/edgar": {},
    "../data/preliminary-earnings.json": {},
  });
  const row = (...cells) => "<tr>" + cells.map(c => "<td>" + c + "</td>").join("") + "</tr>";
  const dates = ["November 27, 2026", "November 28, 2025"];
  const html = "Consolidated Statements of Income (in millions)<table>" +
    row("Three Months Ended", "Twelve Months Ended") + row(...dates, ...dates) +
    row("Total revenue", "$6,866", 6194, 26642, 23769) + row("Gross profit", 6053, 5545, 23687, 21218) +
    row("Operating income", 2418, 2261, 9428, 8706) + row("Income before income taxes", 2376, 2264, 9393, 8734) +
    row("Provision for income taxes", 511, 408, 2100, 1604) +
    row("Shares used to compute basic net income per share", 387, 417, 399, 427) +
    "</table>Consolidated Balance Sheets (in millions)<table>" + row(...dates) +
    row("Cash and cash equivalents", 4726, 5431) + row("Debt", 1349, "&#8212;") + row("Debt", 4743, 6210) +
    row("Total stockholders&#8217; equity", 12161, 11623) + "</table>";
  const parse = text => parsePreliminaryEarnings(text, "", "2026-12-09", "USD");
  assert.equal(parse(html).averageBasicShares, 387000000);
  assert.equal(parse(html).annualRoic.toFixed(2), "54.35");
  assert.equal(parse(html.replace("4743", "unknown")).annualRoic, undefined);
  assert.equal(parse(html.replaceAll("November 28, 2025", "August 28, 2026")).annualRoic, undefined);
});

test("quarterly segments must reconcile and share units can differ from dollars", () => {
  const { parsePreliminaryEarnings } = load("preliminaryEarnings", {
    "next/cache": { unstable_cache: fn => fn },
    "@/lib/edgar": {},
    "../data/preliminary-earnings.json": {},
  });
  const row = (...cells) => "<tr>" + cells.map(c => "<td>" + c + "</td>").join("") + "</tr>";
  const html = "Consolidated Statements of Income (in millions)<table>" +
    row("12 Weeks Ended", "November 22, 2026") + row("Net sales", "$74,355") +
    row("Membership fees", "1,412") + row("Total revenue", "75,767") +
    row("Net income", "2,514") + row("Diluted earnings per share", "5.66") +
    row("Shares used in calculation (000s):") + row("Basic", "443,847") +
    "</table><table>" + row("Revenue by segment", "Q4 26") +
    row("East", 50000) + row("West", 25767) + "</table>";
  const parse = text => parsePreliminaryEarnings(text, "", "2026-12-10", "USD");
  const release = parse(html);
  assert.equal(release.averageBasicShares, 443847000);
  assert.equal(release.metrics["Net Sales"], 74355000000);
  assert.equal(release.metrics["Membership Fee Revenue"], 1412000000);
  assert.equal(release.metrics["East Segment Revenue"], 50000000000);
  assert.equal(parse(html.replace("25767", "25768")).metrics["East Segment Revenue"], undefined);
  assert.equal(parse(html.replace("Q4 26", "FY 26")).metrics["East Segment Revenue"], undefined);
});

test("share history preserves dated filings without filling missing quarters", () => {
  const { reportedShareHistory } = load("fiscalQuarter");
  const dates = ["2026-05-31", "2026-08-31"];
  assert.deepEqual(reportedShareHistory([...dates, "2027-02-28"], [1, 2, 3], "2027-02-28", false).dates, dates);
  assert.deepEqual(reportedShareHistory(dates, [0.667, 0.669], "2026-11-30", false).dates, dates);
  assert.deepEqual(reportedShareHistory(dates, [0.667, 0.669], "2026-05-31", false).dates, []);
  assert.deepEqual(reportedShareHistory(["2024-10-31", "2025-10-31"], [1, 2], "2026-01-31", false).values, [1, 2]);
});

test("Fundamental charts require a current uninterrupted suffix", () => {
  const { currentFundamentalHistory: history } = load("fiscalQuarter");
  const dates = ["2024-09-01", "2024-11-24", "2025-05-11", "2025-08-31", "2025-11-23"];
  const values = [1, 2, 0, 4, 5];
  assert.deepEqual(history(dates, values, dates[4]).values, [0, 4, 5]);
  assert.deepEqual(history(dates, values, "2026-11-22").values, []);
  assert.deepEqual(history(dates, values, dates[2]).values, []);
  assert.deepEqual(history(dates, [1, 2, 3, NaN, 5], dates[4]).values, []);
  assert.deepEqual(history(dates, [1], dates[4]).values, []);
  assert.deepEqual(history(["2024-09-01", "2025-08-31"], [1, 2], "2025-08-31", true).values, [1, 2]);
  assert.deepEqual(history(["2024-09-01", "2026-08-30"], [1, 2], "2026-08-30", true).values, []);
});

test("Advanced report changes distinguish consecutive quarters from missing quarters and annual reports", () => {
  const { reportedPeriodChange } = load("fiscalQuarter");
  const point = (date, value) => ({ time: Date.parse(date), value });
  const june = point("2026-06-30", 2.56);
  const september = point("2026-09-30", 7.56);
  const previousSeptember = point("2025-09-30", 0.81);
  assert.equal(reportedPeriodChange(september, june, false).basis, "QoQ");
  assert.deepEqual(reportedPeriodChange(june, previousSeptember, false), {
    fraction: (2.56 - 0.81) / 0.81, basis: "vs. prior report",
  });
  assert.equal(reportedPeriodChange(september, previousSeptember, true).basis, "YoY");
  assert.equal(reportedPeriodChange(june, undefined, false), null);
  assert.equal(reportedPeriodChange(june, { ...previousSeptember, value: 0 }, false), null);
});

test("Advanced YoY growth uses the matching report even when intervening quarters are missing", () => {
  const { priorYearReport, reportedPeriodChange } = load("fiscalQuarter");
  const point = (date, value) => ({ time: Date.parse(date), value });
  const current = point("2026-09-30", 30.71);
  const yearAgo = point("2025-09-27", 15.16);
  const priorQuarter = point("2026-06-30", 24.77);
  const match = priorYearReport(current, [yearAgo, priorQuarter]);
  assert.equal(match, yearAgo);
  assert.deepEqual(reportedPeriodChange(current, match, true), {
    fraction: (30.71 - 15.16) / 15.16, basis: "YoY",
  });
  assert.equal(priorYearReport(current, [priorQuarter]), undefined);
  assert.equal(reportedPeriodChange(current, { ...yearAgo, value: 0 }, true), null);
});

test("quarterly RPO follows the dated table and ignores acquisition footnotes", () => {
  const { reportedObligationTable } = load("remainingPerformanceObligations", { "@/lib/edgar": {} });
  const filing = "Remaining performance obligation consisted of the following (in billions): " +
    "Current Noncurrent Total As of July 31, 2018* $ 9.8 $ 11.2 $ 21.0 *Includes $200 million";
  assert.deepEqual(reportedObligationTable(filing, "2018-07-31"), { current: 9.8, total: 21 });
  assert.equal(reportedObligationTable(filing, "2018-04-30"), null);
  assert.equal(reportedObligationTable(filing.replace("21.0", "21.8"), "2018-07-31"), null);
});

test("reported RPO respects a dated notes disclosure in thousands", () => {
  const { reportedUsdObligations } = load("remainingPerformanceObligations", { "@/lib/edgar": {} });
  const html = '<xbrli:context id="period"><xbrli:instant>2026-09-30</xbrli:instant></xbrli:context>' +
    '<xbrli:unit id="usd"><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unit>' +
    '(In thousands, except share and per share data) As of September 30, 2026, approximately $' +
    '<ix:nonFraction contextRef="period" unitRef="usd" name="us-gaap:RevenueRemainingPerformanceObligation" scale="0">' +
    '254,600</ix:nonFraction> of remaining performance obligations are expected to be recognized';
  assert.equal(reportedUsdObligations(html, "2026-09-30"), 254_600_000);
  assert.equal(reportedUsdObligations(html.replace('scale="0"', 'scale="3"'), "2026-09-30"), 254_600_000);
  assert.equal(reportedUsdObligations(html.replace("(In thousands, except share and per share data)", ""), "2026-09-30"), 254_600);
  assert.equal(reportedUsdObligations(html, "2026-06-30"), null);
});

test("quarter four reconciles the same segment members and all four consolidated totals", () => {
  const { fourthQuarterSegments, reportedSegments } = load("segmentRevenue");
  const ends = ["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"];
  function segments(start, end, values) {
    const facts = ["", "test:EastMember", "test:WestMember"].map((member, i) =>
      ({ member, val: values[i] * 1e9, unit: "USD", start, end, concept: "us-gaap:Revenues" }));
    return reportedSegments(facts, "filing", end, "USD");
  }
  const revenue = { ends, values: [5, 5, 5, 8] };
  const year = segments("2026-01-01", ends[3], [23, 14, 9]);
  const history = ["2026-01-01", "2026-04-01", "2026-07-01"].flatMap((start, i) =>
    segments(start, ends[i], [5, 3, 2]));
  assert.deepEqual(fourthQuarterSegments(year, history, revenue).map(x => x.value), [5, 3]);
  assert.deepEqual(fourthQuarterSegments(year, history.slice(1), revenue), []);
  assert.deepEqual(fourthQuarterSegments(year, history, { ends, values: [5, 4, 6, 8] }), []);
  assert.deepEqual(segments("2026-01-01", ends[3], [23, 14, 8]), []);
  history[0].source_locator = history[0].source_locator.replace("EastMember", "OtherMember");
  assert.deepEqual(fourthQuarterSegments(year, history, revenue), []);
});

test("Advanced concurrent responses append a release once without changing stored values", async () => {
  const series = [{ label: "Services Revenue", unit: "billions", currency: "USD",
    dates: ["2026-06-30"], values: [1], sources: [] }];
  const { GET } = load("../app/api/stock/[ticker]/kpis/route", {
    "@/lib/advancedEarningsDates": {},
    "@/lib/advancedKpiProjection": { loadAdvancedKpiDates: async () => ({}) },
    "@/lib/companyKpiMetrics": { segmentRevenueName: () => null },
    "@/lib/market": { normalizeTicker: ticker => ticker },
    "@/lib/stockStore": { readCompanyKpiSeries: async () => series },
    "@/lib/preliminaryEarnings": { readPreliminaryEarnings: async () => ({ release: {
      periodEnd: "2026-09-30", filed: "2026-10-30", currency: "USD", metrics: { "Services Revenue": 2e9 },
    } }) },
  });
  const request = new Request("http://localhost/api/stock/ABC/kpis?includeDates=1");
  const responses = await Promise.all([1, 2].map(() => GET(request, { params: { ticker: "ABC" } })));
  for (const response of responses) {
    const data = await response.json();
    assert.deepEqual(data.metrics[0].values, [1, 2]);
    assert.deepEqual(data.earningsDates, { "2026-09-30": "2026-10-30" });
  }
  assert.deepEqual(series[0].values, [1]);
});

test("an old earnings release after period end does not create a second quarter", async () => {
  const { readPreliminaryEarnings } = load("preliminaryEarnings", {
    "next/cache": { unstable_cache: fn => fn },
    "../data/preliminary-earnings.json": { default: {} },
    "@/lib/edgar": {
      resolveCik: async () => 123,
      listFinancialFilings: async () => [
        { accession: "0000000123-26-000101", date: "2026-10-25" },
        { accession: "0000000123-26-000088", date: "2026-11-17", earningsRelease: true },
      ],
      secFetch: () => { throw new Error("Old exhibit should not be fetched"); },
    },
  });
  const result = await readPreliminaryEarnings("NVDA", "USD", "2026-10-25");
  assert.equal(result.release, null);
  assert.equal(result.releaseUnavailable, false);
});
test("ETF signals and dated transitions only use closing prices and the SMA", () => {
  const { fundSignalAt, applyRiskOutlookSignal } = load("stockSignal");
  const { graphHoverSignal, recentSignalChanges, stockSignalAsOf, stockSignalSeries } = load("signalHistory");
  const dates = Array.from({ length: 51 }, (_, i) => new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10));
  const closes = [...Array(49).fill(100), 80, 105];
  const risk = [{ publishedDate: dates[48], high: true }];
  const inputs = {
    isFund: true, dates, closes, revenueValues: [], revenueEnds: [], evQuarters: [],
    dailyEv: [], peDays: [], businessRiskHistory: risk,
  };
  const expected = ["Hold", "Buy", "Hold"];
  assert.deepEqual(stockSignalSeries(inputs).slice(-3), expected);
  assert.deepEqual([48, 49, 50].map(day => stockSignalAsOf(inputs, day)), expected);
  assert.equal(fundSignalAt(closes.slice(0, 50)), "Buy");
  assert.equal(graphHoverSignal(inputs, 49, dates[49], risk).value, "Buy");
  assert.equal(applyRiskOutlookSignal({ isFund: true, signal: "Buy" }, "force-sell").signal, "Buy");
  assert.deepEqual(recentSignalChanges(inputs).map(({ date, from, to }) => [date, from, to]), [
    [dates[50], "Buy", "Hold"], [dates[49], "Hold", "Buy"],
  ]);

  const longDates = Array.from({ length: 202 }, (_, i) => new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10));
  const longCloses = [...Array(150).fill(90), ...Array(48).fill(110), 85, 85, 100, 115];
  const longInputs = { ...inputs, dates: longDates, closes: longCloses,
    businessRiskHistory: [{ publishedDate: longDates[199], high: true }] };
  assert.deepEqual(stockSignalSeries(longInputs).slice(-4), ["Buy", "Strong Buy", "Buy", "Hold"]);
  assert.equal(graphHoverSignal(longInputs, 199, longDates[199], longInputs.businessRiskHistory).value, "Strong Buy");
  assert.deepEqual(recentSignalChanges(longInputs, 3).map(({ date, from, to }) => [date, from, to]), [
    [longDates[201], "Buy", "Hold"], [longDates[200], "Strong Buy", "Buy"], [longDates[199], "Buy", "Strong Buy"],
  ]);
  const aboveShortBelowLong = [...Array(150).fill(110), ...Array(49).fill(90), 95];
  assert.equal(fundSignalAt(aboveShortBelowLong), "Strong Buy");
  const splitInputs = { ...inputs, dates: longDates.slice(0, 200), closes: aboveShortBelowLong };
  assert.equal(stockSignalSeries(splitInputs).at(-1), "Strong Buy");
  assert.equal(recentSignalChanges(splitInputs)[0].to, "Strong Buy");
});

test("verified splits normalize mixed share-count bases when stored prices are already adjusted", () => {
  const { priceSplits, sharesOnPriceBasis } = load("valuationReview");
  const ends = ["2019-06-29", "2019-09-28", "2019-12-28", "2020-03-28", "2020-06-27", "2020-09-26"];
  const counts = [4.531395, 17.772945, 4.384959, 4.323987, 4.283939, 16.976763];
  const history = {
    dates: ["2019-06-28", "2020-08-28", "2020-08-31", "2020-09-28"],
    rawCloses: [49, 124, 129, 115],
    closes: [49, 124, 129, 115],
  };
  assert.deepEqual(priceSplits(history), []);
  const adjusted = sharesOnPriceBasis({
    operatingIncome: { ends, values: [] },
    balances: Object.fromEntries(ends.map((date, i) => [date, { shares: counts[i] }])),
  }, history, [{ date: "2020-08-31", factor: 4 }]);
  assert.deepEqual(ends.map(date => adjusted.shares.get(date) * adjusted.factorAfter(date)),
    [18.12558, 17.772945, 17.539836, 17.295948, 17.135756, 16.976763]);
});

test("share charts require a filing split tag and a matching change in cover-page share counts", () => {
  const { filingShareSplits } = load("edgar", {
    "@/lib/market": {}, fs: {}, path: { default: { join: (...parts) => parts.join("/") } },
  });
  const date = "2024-02-01";
  const history = {
    dates: ["2023-12-29", "2024-02-01", "2024-04-01"], asOf: "2024-04-01",
    closes: [25, 24, 26], rawCloses: [25, 24, 26],
  };
  const covers = [
    { end: "2024-01-10", filed: "2024-01-12", val: 100_000_000 },
    { end: "2024-03-10", filed: "2024-03-12", val: 398_000_000 },
  ];
  const tags = [{ end: date, val: 4 }];
  const facts = { facts: {
    dei: { EntityCommonStockSharesOutstanding: { units: { shares: covers } } },
    "us-gaap": { StockholdersEquityNoteStockSplitConversionRatio1: { units: { pure: tags } } },
  } };
  assert.deepEqual(filingShareSplits(facts, history, "EXAMPLE"), [{ date, factor: 4 }]);
  tags.push({ end: "2024-02-08", val: 4 });
  assert.deepEqual(filingShareSplits(facts, history, "EXAMPLE"), []);
  tags.pop();
  covers[1].val = 150_000_000;
  assert.deepEqual(filingShareSplits(facts, history, "EXAMPLE"), []);
});

test("FCF yield can identify when the raw close already reflects a verified split", () => {
  const { rawPriceSplitFactor } = load("valuationReview");
  const event = { date: "2020-08-31", factor: 4 };
  const history = { dates: ["2020-08-28", "2020-08-31"], rawCloses: [125, 129] };
  assert.equal(rawPriceSplitFactor(history, event), 1);
  assert.equal(rawPriceSplitFactor({ ...history, rawCloses: [500, 129] }, event), 4);
  assert.equal(rawPriceSplitFactor({ ...history, rawCloses: [250, 129] }, event), null);
  assert.equal(rawPriceSplitFactor({ ...history, dates: ["2020-08-01", "2020-08-31"] }, event), null);
});

test("a corroborated period-end share count survives mis-scaled statement or cover facts", () => {
  const { reportedShareObservations } = load("edgar", {
    "@/lib/market": {}, fs: {}, path: { default: { join: (...parts) => parts.join("/") } },
  });
  const end = "2024-12-31";
  const count = 98_000_000;
  for (const [cover, average] of [[count, count * 1_000], [count * 1_000_000, count]]) {
    const fact = (date, val) => ({ units: { shares: [{ end: date, val, filed: "2025-02-28" }] } });
    const facts = { facts: {
      dei: { EntityCommonStockSharesOutstanding: fact("2025-02-20", cover) },
      "us-gaap": {
        CommonStockSharesOutstanding: fact(end, count),
        WeightedAverageNumberOfSharesOutstandingBasic: fact(end, average),
        WeightedAverageNumberOfDilutedSharesOutstanding: fact(end, average),
      },
    } };
    assert.equal(new Map(reportedShareObservations(facts)).get(end), count);
  }
});
