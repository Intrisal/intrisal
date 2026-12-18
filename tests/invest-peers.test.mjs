import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../lib/investPeerMatch.ts", import.meta.url), "utf8");
const module = {};
new Function("exports", ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText)(module);
const { depositAmount, matchPeers, portfolioWeights } = module;

const now = Date.parse("2026-12-17");
const bands = { A: 1, B: 2, C: 3, D: 4 };
const manager = (cik, ...rows) => ({
  cik, name: cik, periodEnd: "2026-09-30", filedAt: "2026-11-12",
  url: "https://www.sec.gov/Archives/edgar/data/1/filing.htm",
  holdings: rows.map(([ticker, weight]) => ({ name: ticker || "Unknown", ticker, weight })),
});
const ids = results => results.map(r => r.manager.cik);

test("manual amount is optional and accepts grouped cents but no rounding or malformed numbers", () => {
  assert.equal(depositAmount(" "), null);
  assert.equal(depositAmount("1,000.01"), 1000.01);
  assert.equal(depositAmount("0.01"), .01);
  for (const invalid of ["0", "-23", "00,01", "1,02", "1.111", "1e4", "Infinity", "9999999999999"]) {
    assert.ok(Number.isNaN(depositAmount(invalid)));
  }
});

test("positions are aggregated across accounts and missing valuations never count as zero", () => {
  const weights = portfolioWeights([{ ticker: "A", value: 10 }, { ticker: "A", value: 15 }, { ticker: "B", value: 75 }]);
  assert.deepEqual([...weights], [["A", 25], ["B", 75]]);
  assert.equal(portfolioWeights([{ ticker: "A", value: 10 }, { ticker: "B", value: null }]), null);
  const [match] = matchPeers([manager("one", ["A", 20], ["A", 30], ["B", 50])], bands, 2, weights, now);
  assert.equal(match.overlap, 75);
});

test("show four distinct managers; risk-only and unlocked overlap produce different rankings", () => {
  const managers = [
    manager("a", ["A", 100]), manager("b", ["B", 100]), manager("c", ["C", 100]),
    manager("d", ["D", 100]), manager("e", ["B", 90], ["D", 10]), manager("b", ["B", 100]),
  ];
  assert.deepEqual(ids(matchPeers(managers, bands, 1, new Map(), now)), ["a", "b", "e", "c"]);
  assert.equal(ids(matchPeers(managers, bands, 1, new Map([["B", 100]]), now))[0], "b");
  assert.equal(ids(matchPeers(managers, bands, 4, new Map(), now))[0], "d");
});

test("do not pad results with stale, future, malformed, or weakly mapped books", () => {
  const good = manager("ok", ["B", 60], [null, 40]);
  const matches = matchPeers([
    good, { ...good, cik: "stale", periodEnd: "2026-06-30" },
    { ...good, cik: "future", filedAt: "2027-01-01" }, { ...good, cik: "invalid", url: "https://example.com" },
    manager("weak", ["A", 59], [null, 41]), manager("partial", ["A", 90]),
    manager("bad", ["A", 101], [null, -1]),
  ], bands, 2, new Map(), now);
  assert.deepEqual(ids(matches), ["ok"]);
  assert.equal(matches[0].covered, 60);
  assert.equal(matches[0].score, 60);
});

test("newer disclosure supersedes a closer match and amendments override earlier data", () => {
  const earlier = manager("same", ["A", 100]);
  const revised = { ...manager("same", ["B", 100]), filedAt: "2026-11-20" };
  const [match] = matchPeers([revised, earlier], bands, 1, new Map([["A", 100]]), now);
  assert.equal(match.overlap, 0);
  assert.equal(match.manager, revised);
});
