import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { extname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
registerHooks({ resolve(specifier, context, next) {
  if (!specifier.startsWith("@/")) return next(specifier, context);
  const local = resolve(specifier.slice(2));
  return next(extname(local) && existsSync(local) ? local : local + ".ts", context);
} });
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText, file);
const { coverShareCounts, listedShares } = require("../lib/coverShares.ts");
const { currentMarketCap, reviewedListedShares } = require("../lib/marketCap.ts");

const context = (id, member, cik = 1) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="x">${cik}</xbrli:identifier>${
  member ? `<xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementClassOfStockAxis">${member}</xbrldi:explicitMember></xbrli:segment>` : ""
}</xbrli:entity><xbrli:period><xbrli:instant>2026-10-28</xbrli:instant></xbrli:period></xbrli:context>`;
const fact = (id, value) => `<ix:nonFraction name="dei:EntityCommonStockSharesOutstanding" contextRef="${id}" scale="0">${value}</ix:nonFraction>`;
const filing = (extra) => ({ revenue: { ends: ["2026-09-30"], values: [1] }, balances: {}, sharesOutstandingBillions: 1, ...extra });

test("cover counts add every ordinary share class and ignore preferred and other registrants", () => {
  const html = context("a", "us-gaap:CommonClassAMember") + context("b", "us-gaap:CommonClassBMember")
    + context("p", "us-gaap:SeriesAPreferredStockMember") + context("x", "us-gaap:CommonClassCMember", 2)
    + fact("a", "280,887,752") + fact("b", "1,206,998,658") + fact("p", "500") + fact("x", "900");
  const [count] = coverShareCounts(html, 1, "2026-09-30");
  assert.equal(count.shares, 1_487_886_410);
  assert.equal(count.date, "2026-10-28");
  assert.deepEqual(coverShareCounts(html, 1, "2026-01-31"), []);
});

test("classes convert into the listed security", () => {
  const classes = [{ member: "us-gaap:CommonClassAMember", shares: 480_476 }, { member: "us-gaap:CommonClassBMember", shares: 1_403_805_594 }];
  const count = { shares: 1_404_286_070, classes };
  const a = listedShares("BRK.A", count), b = listedShares("BRK.B", count);
  assert.ok(Math.abs(a - 1_416_346) < 1);
  assert.ok(Math.abs(b / a - 1500) < 1e-6);
  assert.equal(listedShares("NKE", count), count.shares);
  assert.equal(listedShares("PCG", { shares: 2_680_173_293, classes: [] }), 2_202_429_703);
});

test("market cap needs a cover count where class counts were unverified", () => {
  assert.equal(currentMarketCap("SPG", filing(), 10), null);
  assert.equal(currentMarketCap("SPG", filing({ sharesOutstandingAsOf: "2026-09-30" }), 10), 10);
  // A count older than the latest quarter falls back to the consistency check.
  const mismatched = { balances: { "2026-09-30": { shares: 3 } } };
  assert.equal(currentMarketCap("AAPL", filing({ ...mismatched, sharesOutstandingAsOf: "2026-06-30" }), 10), null);
  assert.equal(currentMarketCap("AAPL", filing({ ...mismatched, sharesOutstandingAsOf: "2026-10-20" }), 10), 10);
});

test("foreign issuers use depositary share ratios until the annual count is stale", () => {
  const now = Date.parse("2027-01-01");
  assert.ok(Math.abs(reviewedListedShares("BABA", now).billions - 18.669888147 / 8) < 1e-9);
  assert.ok(Math.abs(currentMarketCap("BABA", filing({ sharesOutstandingBillions: 18.67 }), 80, now) - 186.69888147) < 1e-6);
  assert.equal(reviewedListedShares("BABA", Date.parse("2028-06-01")), null);
  assert.equal(reviewedListedShares("AAPL", now), null);
});
