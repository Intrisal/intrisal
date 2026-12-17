import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = name => readFileSync(join(root, "tests/fixtures/holdings-import", name), "utf8");

function load(name) {
  const cache = new Map();
  function loadPath(fileUrl) {
    const key = fileUrl.href;
    if (cache.has(key)) return cache.get(key);
    const require = createRequire(fileUrl);
    let sourcePath = fileUrl;
    try {
      readFileSync(fileUrl);
    } catch {
      sourcePath = new URL(fileUrl.href.replace(/\.ts$/, "") + ".ts");
    }
    const compiled = ts.transpileModule(readFileSync(sourcePath, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        resolveJsonModule: true,
      },
    }).outputText;
    const exports = {};
    cache.set(key, exports);
    new Function("exports", "require", "__filename", "__dirname", compiled)(
      exports,
      (module) => {
        if (module.startsWith("@/")) {
          const rel = module.slice(2);
          if (rel.endsWith(".json")) {
            return require(join(root, rel));
          }
          return loadPath(new URL("../" + rel + ".ts", import.meta.url));
        }
        if (module.startsWith("./") || module.startsWith("../")) {
          if (module.endsWith(".json")) {
            return require(fileURLToPath(new URL(module, sourcePath)));
          }
          if (module.endsWith(".ts") || module.endsWith(".js")) {
            return loadPath(new URL(module, sourcePath));
          }
          const asFile = new URL(module + ".ts", sourcePath);
          try {
            readFileSync(asFile);
            return loadPath(asFile);
          } catch {
            return loadPath(new URL(module + "/index.ts", sourcePath));
          }
        }
        return require(module);
      },
      fileURLToPath(sourcePath),
      dirname(fileURLToPath(sourcePath)),
    );
    return exports;
  }
  return loadPath(new URL("../lib/" + name + ".ts", import.meta.url));
}

const importLib = load("holdingsImport/index");
const portfolio = load("holdingsPortfolio");

test("generic CSV normalizes fractional shares, accounts, and unsupported tickers", () => {
  const parsed = importLib.parseHoldingsCsv(fixture("generic.csv"));
  assert.equal(parsed.detected.broker, "generic");
  const { rows, summary } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  const byKey = Object.fromEntries(rows.map(r => [`${r.ticker}:${r.account}`, r]));

  assert.equal(byKey["AAPL:TFSA"].shares, 10);
  assert.equal(byKey["AAPL:TFSA"].avgCost, 225.5);
  assert.equal(byKey["MSFT:TFSA"].shares, 5.25);
  assert.equal(byKey["VFV:RRSP"].currency, "CAD");
  assert.equal(byKey["AAPL:RRSP"].account, "RRSP");
  assert.equal(byKey["ZZZZ:TFSA"].unsupported, true);
  assert.ok(byKey["ZZZZ:TFSA"].warnings.some(w => /Unsupported/i.test(w)));
  assert.equal(summary.total, 5);
  assert.equal(summary.unsupported, 1);
});

test("Wealthsimple fingerprint maps account + quantity without inventing avg cost", () => {
  const parsed = importLib.parseHoldingsCsv(fixture("wealthsimple.csv"));
  assert.equal(parsed.detected.broker, "wealthsimple");
  assert.ok(parsed.detected.mapping.ticker);
  assert.ok(parsed.detected.mapping.shares);
  assert.ok(parsed.detected.mapping.account);
  assert.equal(parsed.detected.mapping.avgCost, undefined);

  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  const aapl = rows.find(r => r.ticker === "AAPL");
  assert.equal(aapl.shares, 12.3456);
  assert.equal(aapl.avgCost, null);
  assert.equal(aapl.account, "TFSA");
  assert.equal(aapl.currency, "USD");
  assert.equal(rows.find(r => r.ticker === "FAKE").unsupported, true);
});

test("Questrade fingerprint keeps avg price and flags value mismatches", () => {
  const parsed = importLib.parseHoldingsCsv(fixture("questrade.csv"));
  assert.equal(parsed.detected.broker, "questrade");
  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  const nvda = rows.find(r => r.ticker === "NVDA");
  assert.equal(nvda.shares, 3.5);
  assert.equal(nvda.avgCost, 112.5);
  const aapl = rows.find(r => r.ticker === "AAPL");
  assert.ok(aapl.warnings.some(w => /does not match market value/i.test(w)));
  const shop = rows.find(r => r.ticker === "SHOP" || r.ticker === "SHOP.TO");
  assert.ok(shop);
  assert.ok(shop.warnings.some(w => /Canadian/i.test(w)) || shop.listingHint === "tsx");
});

test("duplicate ticker+account rows are flagged and malformed shares skipped", () => {
  const parsed = importLib.parseHoldingsCsv(fixture("duplicates.csv"));
  const { rows, summary } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  const apples = rows.filter(r => r.ticker === "AAPL");
  assert.equal(apples.length, 2);
  assert.ok(apples.every(r => r.duplicateInFile));
  const msft = rows.find(r => r.ticker === "MSFT");
  assert.equal(msft.unsupported, true);
  assert.ok(summary.skipped >= 1);
});

test("identical existing holdings are detected for replace offer", () => {
  const parsed = importLib.parseHoldingsCsv(fixture("generic.csv"));
  const existing = [
    portfolio.normalizeHoldingPosition({ ticker: "AAPL", shares: 10, target: 0, averagePrice: 225.5, account: "TFSA" }),
  ];
  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, existing);
  assert.equal(rows.find(r => r.ticker === "AAPL" && r.account === "TFSA").identicalExisting, true);
});

test("merge vs replace portfolio helpers keep cash and account keys", () => {
  const existing = [
    portfolio.normalizeHoldingPosition({ ticker: "cash:USD", shares: 100, target: 0 }),
    portfolio.normalizeHoldingPosition({ ticker: "AAPL", shares: 1, target: 10, account: "TFSA" }),
  ];
  const imported = [
    portfolio.normalizeHoldingPosition({ ticker: "MSFT", shares: 2, target: 0, account: "RRSP" }),
  ];
  const merged = portfolio.applyImportedHoldings(existing, imported, "merge");
  assert.equal(merged.length, 3);
  const replaced = portfolio.applyImportedHoldings(existing, imported, "replace");
  assert.equal(replaced.some(p => p.ticker === "cash:USD"), true);
  assert.equal(replaced.some(p => p.ticker === "AAPL"), false);
  assert.equal(replaced.some(p => p.ticker === "MSFT" && p.account === "RRSP"), true);
});

test("OCR text extraction matches covered tickers, accounts, and OCR confusions", () => {
  const rows = importLib.extractHoldingsFromOcrText(fixture("screenshot-ocr.txt"));
  const aapl = rows.find(r => r.ticker === "AAPL" && r.account === "TFSA");
  assert.ok(aapl);
  assert.equal(aapl.shares, 12.3456);
  assert.equal(aapl.confidence, "high");
  assert.equal(aapl.avgCost, null);
  assert.equal(rows.find(r => r.ticker === "NVDA")?.account, "RRSP");
  assert.equal(rows.some(r => r.ticker === "FAKE"), false);
  // Fuzzy AAP1 → AAPL under RRSP context; exact AAPL stays on TFSA.
  assert.equal(rows.filter(r => r.ticker === "AAPL").length, 2);
  assert.equal(rows.find(r => r.ticker === "AAPL" && r.account === "RRSP")?.confidence !== "high", true);
});

test("OCR glyph confusions map AAP1 to AAPL", () => {
  const match = importLib.matchCoveredTicker("AAP1");
  assert.ok(match);
  assert.equal(match.ticker, "AAPL");
  assert.equal(match.exact, false);
});

test("issuer names never collapse into one-letter tickers", () => {
  assert.equal(importLib.matchCoveredTicker("DIREXION"), null);
  assert.equal(importLib.matchCoveredTicker("VANGUARD"), null);
  const rows = importLib.extractHoldingsFromOcrText("DIREXION Daily Bull 23.5115 10.00 235.00");
  assert.equal(rows.some(r => r.ticker === "D"), false);
});

test("screenshot preview leaves low-confidence rows unchecked", () => {
  const extracted = importLib.extractHoldingsFromOcrText("AAP1 Mystery 2 10 20");
  const { rows } = importLib.buildImportPreview(extracted, []);
  assert.ok(rows.length >= 1);
  const row = rows[0];
  assert.equal(row.ticker, "AAPL");
  if (row.confidence === "low") assert.equal(row.selected, false);
});

test("pasted TSV table parses like a CSV with high-accuracy path", () => {
  const text = "Ticker\tShares\tAvg Price\tCurrency\tAccount\nAAPL\t10\t190.5\tUSD\tTFSA\nMSFT\t5.25\t380\tUSD\tRRSP\n";
  const parsed = importLib.parseHoldingsPaste(text);
  assert.equal(parsed.detected.broker, "generic");
  const { rows, summary } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  assert.equal(summary.imported, 2);
  assert.equal(rows.find(r => r.ticker === "AAPL")?.shares, 10);
  assert.equal(rows.find(r => r.ticker === "MSFT")?.account, "RRSP");
});

test("IBKR and Schwab-style CSVs auto-map Symbol/Quantity without custom UI", () => {
  for (const name of ["ibkr.csv", "schwab.csv"]) {
    const parsed = importLib.parseHoldingsCsv(fixture(name));
    assert.ok(importLib.mappingComplete(parsed.detected.mapping), name);
    assert.notEqual(parsed.detected.confidence, "custom", name);
    const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
    assert.ok(rows.length >= 2, name);
    assert.ok(rows.every(r => r.ticker && r.shares > 0), name);
  }
});

test("headerless pasted TSV infers ticker and shares columns", () => {
  const parsed = importLib.parseHoldingsPaste(fixture("headerless.tsv"));
  assert.ok(importLib.mappingComplete(parsed.detected.mapping));
  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  assert.equal(rows.find(r => r.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(r => r.ticker === "NVDA")?.shares, 1.25);
});

test("exchange-prefixed symbols normalize for any brokerage export", () => {
  const text = "Symbol,Quantity\nNASDAQ:AAPL,2\nTSE:VFV,10\n";
  const parsed = importLib.parseHoldingsCsv(text);
  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  assert.equal(rows.find(r => r.ticker === "AAPL")?.shares, 2);
  assert.ok(rows.some(r => r.ticker === "VFV"));
});
