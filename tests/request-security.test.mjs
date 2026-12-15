import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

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

test("disruption candidates require a verbatim quote from a relevant filing", () => {
  const { filingEvidenceExcerpts, groundedEvidence } = load("disruptionEvidence", {
    "@/lib/adminData": {}, "@/lib/edgar": {}, "@/lib/market": {}, "@/lib/stockStore": {},
  });
  const quote = "We observed customer churn after clients switched to Adobe Photoshop.";
  const text = filingEvidenceExcerpts(`<DOCUMENT>\n<TYPE>EX-99.1\n<TEXT><p>${quote}</p></TEXT>\n</DOCUMENT>`);
  const job = { tickers: ["SOURCE"], filed_on: "2026-12-15" };
  const source = "https://www.sec.gov/Archives/example";
  const candidate = { category: "pressure", ticker: "ADBE", product: "Photoshop", reason: "Customers switched products.", quote };
  assert.equal(groundedEvidence(candidate, text, job, source).quote, quote);
  assert.equal(groundedEvidence({ ...candidate, quote: "Invented quote about Adobe Photoshop." }, text, job, source), null);
  assert.equal(groundedEvidence({ ...candidate, ticker: "INTU" }, text, job, source), null);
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
