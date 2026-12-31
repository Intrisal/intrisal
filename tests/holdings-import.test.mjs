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
  const byTicker = Object.fromEntries(rows.map(r => [r.ticker, r]));

  assert.equal(byTicker.AAPL.shares, 12);
  assert.equal(byTicker.AAPL.avgCost, 221.25);
  assert.equal(byTicker.AAPL.account, "Default");
  assert.equal(rows.filter(r => r.ticker === "AAPL").length, 1);
  assert.equal(byTicker.MSFT.shares, 5.25);
  assert.equal(byTicker.VFV.currency, "CAD");
  assert.equal(byTicker.ZZZZ.unsupported, true);
  assert.ok(byTicker.ZZZZ.warnings.some(w => /Unavailable/i.test(w)));
  assert.equal(summary.total, 4);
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
  assert.equal(aapl.account, "Default");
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

test("duplicate ticker rows are combined and malformed shares skipped", () => {
  const parsed = importLib.parseHoldingsCsv(fixture("duplicates.csv"));
  const { rows, summary } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  const apples = rows.filter(r => r.ticker === "AAPL");
  assert.equal(apples.length, 1);
  assert.equal(apples[0].shares, 12);
  assert.equal(apples[0].avgCost, Math.round(((5 * 100 + 7 * 110) / 12) * 10000) / 10000);
  const msft = rows.find(r => r.ticker === "MSFT");
  assert.equal(msft.unsupported, true);
  assert.ok(summary.skipped >= 1);
});

test("identical existing holdings are detected for replace offer", () => {
  const parsed = importLib.parseHoldingsCsv(fixture("generic.csv"));
  const existing = [
    portfolio.normalizeHoldingPosition({ ticker: "AAPL", shares: 10, target: 0, averagePrice: 225.5, account: "TFSA" }),
    portfolio.normalizeHoldingPosition({ ticker: "AAPL", shares: 2, target: 0, averagePrice: 200, account: "RRSP" }),
  ];
  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, existing);
  assert.equal(rows.find(r => r.ticker === "AAPL").identicalExisting, true);
});

test("current portfolio weights become targets that add up to 100", () => {
  const weights = load("holdingsWeights");
  assert.deepEqual(weights.targetsFromCurrentWeights([50, 30, 20]), [50, 30, 20]);
  const uneven = weights.targetsFromCurrentWeights([1, 1, 1]);
  assert.equal(uneven.reduce((sum, value) => sum + value, 0), 100);
  assert.deepEqual(weights.targetsFromCurrentWeights([0, 0]), [0, 0]);
});

test("unset zero targets stay unmarked until a target weight is edited", () => {
  const weights = load("holdingsWeights");
  assert.equal(weights.holdingTargetIsSet({ target: 0 }), false);
  assert.equal(weights.holdingTargetIsSet({ target: 0, targetEdited: true }), true);
  assert.equal(weights.holdingTargetIsSet({ target: 15 }), true);
  const saved = portfolio.normalizeHoldingPosition({ ticker: "VFV", shares: 3, target: 0, targetEdited: true });
  assert.equal(saved.targetEdited, true);
  assert.equal(portfolio.parsePortfolio(portfolio.serializePortfolio([saved]))[0]?.targetEdited, true);
  assert.equal(portfolio.normalizeHoldingPosition({ ticker: "AMD", shares: 1, target: 0 }).targetEdited, undefined);
});

test("merge vs replace portfolio helpers keep cash and combine tickers", () => {
  const existing = [
    portfolio.normalizeHoldingPosition({ ticker: "cash:USD", shares: 100, target: 0 }),
    portfolio.normalizeHoldingPosition({ ticker: "AAPL", shares: 1, target: 10, account: "TFSA" }),
  ];
  const imported = [
    portfolio.normalizeHoldingPosition({ ticker: "MSFT", shares: 2, target: 0, account: "RRSP" }),
  ];
  const merged = portfolio.applyImportedHoldings(existing, imported, "merge");
  assert.equal(merged.length, 3);
  assert.equal(merged.find(p => p.ticker === "AAPL")?.account, "Default");
  const combined = portfolio.applyImportedHoldings(
    [portfolio.normalizeHoldingPosition({ ticker: "AAPL", shares: 10, target: 0, averagePrice: 100, account: "TFSA" })],
    [portfolio.normalizeHoldingPosition({ ticker: "AAPL", shares: 2, target: 0, averagePrice: 200, account: "RRSP" })],
    "merge",
  );
  assert.equal(combined.filter(p => p.ticker === "AAPL").length, 1);
  assert.equal(combined.find(p => p.ticker === "AAPL")?.shares, 12);
  assert.equal(combined.find(p => p.ticker === "AAPL")?.averagePrice, Math.round(((10 * 100 + 2 * 200) / 12) * 10000) / 10000);
  const replaced = portfolio.applyImportedHoldings(existing, imported, "replace");
  assert.equal(replaced.some(p => p.ticker === "cash:USD"), true);
  assert.equal(replaced.some(p => p.ticker === "AAPL"), false);
  assert.equal(replaced.some(p => p.ticker === "MSFT" && p.account === "Default"), true);
});

test("OCR text extraction matches covered tickers, accounts, and OCR confusions", () => {
  const rows = importLib.extractHoldingsFromOcrText(fixture("screenshot-ocr.txt"));
  const aapl = rows.find(r => r.ticker === "AAPL" && r.account === "TFSA");
  assert.ok(aapl);
  assert.equal(aapl.shares, 12.3456);
  assert.equal(aapl.confidence, "high");
  assert.equal(aapl.avgCost, null);
  assert.equal(rows.find(r => r.ticker === "NVDA")?.account, "RRSP");
  assert.equal(rows.find(r => r.ticker === "FAKE")?.unsupported, true);
  assert.ok(rows.find(r => r.ticker === "FAKE")?.warnings.some(w => /Unavailable/i.test(w)));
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
  assert.equal(rows.find(r => r.ticker === "MSFT")?.account, "Default");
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

function ocrWord(text, x, y, width = Math.max(24, text.length * 8)) {
  return { text, confidence: 92, x0: x, y0: y, x1: x + width, y1: y + 14 };
}

test("dark holdings screenshots are detected before OCR", () => {
  assert.equal(importLib.screenshotLooksDark(Array.from({ length: 40 }, () => 28)), true);
  assert.equal(importLib.screenshotLooksDark(Array.from({ length: 40 }, () => 230)), false);
});

test("Questrade layout uses Open Qty and Avg Price, not Closed Qty", () => {
  const words = [
    ocrWord("Symbol", 10, 10), ocrWord("Open", 120, 10), ocrWord("Qty", 160, 10),
    ocrWord("Closed", 230, 10), ocrWord("Qty", 280, 10),
    ocrWord("Avg", 340, 10), ocrWord("Price", 370, 10),
    ocrWord("Price", 450, 10), ocrWord("Mkt", 520, 10), ocrWord("Value", 555, 10),
    ocrWord("AAPL", 10, 40), ocrWord("12.5", 130, 40), ocrWord("4", 250, 40),
    ocrWord("190.25", 345, 40), ocrWord("210.00", 450, 40), ocrWord("2625.00", 530, 40),
  ];
  const rows = importLib.extractHoldingsFromOcrLayout(words);
  const aapl = rows.find(row => row.ticker === "AAPL");
  assert.ok(aapl);
  assert.equal(aapl.shares, 12.5);
  assert.equal(aapl.avgCost, 190.25);
  assert.equal(aapl.confidence, "high");
});

test("shifted Questrade numbers still use Avg Price instead of the market price", () => {
  const words = [
    ocrWord("Symbol", 10, 10), ocrWord("Open", 120, 10), ocrWord("Qty", 160, 10),
    ocrWord("Closed", 230, 10), ocrWord("Qty", 280, 10),
    ocrWord("Avg", 340, 10), ocrWord("Price", 370, 10),
    ocrWord("Price", 450, 10), ocrWord("Mkt", 520, 10), ocrWord("Value", 555, 10),
    ocrWord("AAPL", 10, 40), ocrWord("12.5", 118, 40), ocrWord("0", 210, 40),
    ocrWord("190.25", 300, 40), ocrWord("210.00", 360, 40), ocrWord("2628.13", 530, 40),
  ];
  const rows = importLib.extractHoldingsFromOcrLayout(words);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
});

test("CIBC-style book value becomes average cost only when labeled", () => {
  const words = [
    ocrWord("Symbol", 10, 10), ocrWord("Quantity", 120, 10), ocrWord("Book", 220, 10), ocrWord("Value", 260, 10),
    ocrWord("MSFT", 10, 40), ocrWord("8", 140, 40), ocrWord("3200.00", 230, 40),
  ];
  const rows = importLib.extractHoldingsFromOcrLayout(words);
  const msft = rows.find(row => row.ticker === "MSFT");
  assert.equal(msft.shares, 8);
  assert.equal(msft.avgCost, 400);
});

test("Schwab default positions do not invent average cost", () => {
  const words = [
    ocrWord("Symbol", 10, 10), ocrWord("Quantity", 120, 10), ocrWord("Market", 220, 10), ocrWord("Value", 270, 10),
    ocrWord("NVDA", 10, 40), ocrWord("3", 140, 40), ocrWord("450.00", 230, 40),
  ];
  const rows = importLib.extractHoldingsFromOcrLayout(words);
  assert.equal(rows.find(row => row.ticker === "NVDA")?.shares, 3);
  assert.equal(rows.find(row => row.ticker === "NVDA")?.avgCost, null);
});

test("Webull stacked mobile columns read quantity and average price", () => {
  const words = [
    ocrWord("Symbol", 10, 8),
    ocrWord("Mkt", 140, 8), ocrWord("Value/Qty", 175, 8, 70),
    ocrWord("Last/Avg", 280, 8, 60), ocrWord("Price", 345, 8),
    ocrWord("AAPL", 10, 40),
    ocrWord("2592.58", 150, 36),
    ocrWord("12", 160, 54),
    ocrWord("210.00", 290, 36),
    ocrWord("190.50", 292, 54),
  ];
  const rows = importLib.extractHoldingsFromOcrLayout(words);
  const aapl = rows.find(row => row.ticker === "AAPL");
  assert.ok(aapl);
  assert.equal(aapl.shares, 12);
  assert.equal(aapl.avgCost, 190.5);
});

test("spaced OCR text maps Questrade average price from the header row", () => {
  const text = [
    "Symbol        Open Qty     Closed Qty Avg Price     Price          Mkt Value",
    "AAPL          12.5           0               190.25        210.00        2628.13",
    "MSFT         8               1               380.00        400.00        3200.00",
  ].join("\n");
  const rows = importLib.extractHoldingsFromAlignedOcrText(text);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
  assert.equal(rows.find(row => row.ticker === "MSFT")?.avgCost, 380);
});

test("Robinhood detail labels fill shares and average cost", () => {
  const rows = importLib.extractHoldingsFromOcrText("AAPL Apple\nShares 12.3456\nMarket value $2,592.58\nAverage cost $190.20");
  const aapl = rows.find(row => row.ticker === "AAPL");
  assert.equal(aapl.shares, 12.3456);
  assert.equal(aapl.avgCost, 190.2);
});

test("broker layout catalog covers major brokerages and both themes", () => {
  const catalog = JSON.parse(readFileSync(join(root, "lib/holdingsImport/brokerLayouts.json"), "utf8"));
  const ids = catalog.brokers.map(broker => broker.id);
  for (const id of ["wealthsimple", "questrade", "td", "rbc", "bmo", "cibc", "fidelity", "schwab", "robinhood", "webull", "moomoo", "ibkr", "vanguard", "qtrade", "cashapp", "public", "etrade"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(catalog.brokers.every(broker => broker.themes.includes("light") && broker.themes.includes("dark")));
  assert.equal(importLib.detectScreenshotBroker("Questrade Edge Open Qty Avg Price").id, "questrade");
  assert.equal(importLib.detectScreenshotBroker("Holdings Account Currency Acc. allocation Quantity Price Today's return Total value All time return").id, "wealthsimple");
  assert.equal(importLib.detectScreenshotBroker("AAPL Apple 12 shares 190.00").id, "generic");
  const layout = load("holdingsImport/screenshot/layout");
  const quantityHeaders = ["Quantity", "Open Qty", "Qty #", "Position", "Shares", "Shares owned"];
  const costHeaders = ["Average Cost/Unit", "Average Cost", "Cost Basis Per Share", "Cost/Share", "Price Paid", "Avg Price", "Unit Cost", "Average cost basis", "Trd Prc", "Trade Price"];
  for (const header of quantityHeaders) assert.equal(layout.classifyHoldingsHeader(header), "shares", header);
  for (const header of costHeaders) assert.equal(layout.classifyHoldingsHeader(header), "avgCost", header);
  assert.equal(layout.classifyHoldingsHeader("All-time return"), "allTimeReturn");
  assert.equal(layout.classifyHoldingsHeader("Today's return"), "ignore");
});

test("TD Average Cost/Unit and E*TRADE Price Paid fill average cost", () => {
  const td = importLib.extractHoldingsFromOcrLayout([
    ocrWord("Symbol", 10, 10), ocrWord("Quantity", 120, 10), ocrWord("Average", 220, 10), ocrWord("Cost/Unit", 280, 10, 70),
    ocrWord("TD", 10, 40), ocrWord("15", 140, 40), ocrWord("82.40", 250, 40),
  ]);
  assert.equal(td.find(row => row.ticker === "TD")?.shares, 15);
  assert.equal(td.find(row => row.ticker === "TD")?.avgCost, 82.4);

  const etrade = importLib.extractHoldingsFromOcrLayout([
    ocrWord("Symbol", 10, 10), ocrWord("Qty", 120, 10), ocrWord("#", 150, 10, 12),
    ocrWord("Price", 200, 10), ocrWord("Paid", 240, 10),
    ocrWord("AAPL", 10, 40), ocrWord("4", 130, 40), ocrWord("190.25", 220, 40),
  ]);
  assert.equal(etrade.find(row => row.ticker === "AAPL")?.shares, 4);
  assert.equal(etrade.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
});

test("Fidelity cost basis per share is not treated as total cost", () => {
  const rows = importLib.extractHoldingsFromOcrText("AAPL Apple\nQuantity 10\nCost basis per share $190.25");
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 10);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
});

test("Vanguard total cost divides by quantity", () => {
  const rows = importLib.extractHoldingsFromOcrLayout([
    ocrWord("Symbol", 10, 10), ocrWord("Quantity", 120, 10), ocrWord("Total", 220, 10), ocrWord("Cost", 260, 10),
    ocrWord("VOO", 10, 40), ocrWord("5", 140, 40), ocrWord("2500.00", 230, 40),
  ]);
  assert.equal(rows.find(row => row.ticker === "VOO")?.shares, 5);
  assert.equal(rows.find(row => row.ticker === "VOO")?.avgCost, 500);
});

test("Cash App share counts import without inventing average cost", () => {
  const rows = importLib.extractHoldingsFromOcrText("AAPL Apple\n12.5 shares\nInvestment value $2,592.58");
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, null);
  assert.equal(importLib.detectScreenshotBroker("Cash App Stocks Owned").id, "cashapp");
});

test("missing OCR decimals are restored from price and market value", () => {
  const rows = importLib.extractHoldingsFromAlignedOcrText([
    "Symbol Open Qty Closed Qty Avg Price Price Mkt Value",
    "AAPL Apple 125 0 190.25 21000 262500",
    "MSFT Microsoft 8 0 38000 400.00 320000",
    "ZZZZ Not Covered 9 0 10.00 11.00 99.00",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
  assert.equal(rows.find(row => row.ticker === "MSFT")?.shares, 8);
  assert.equal(rows.find(row => row.ticker === "MSFT")?.avgCost, 380);
  assert.equal(rows.find(row => row.ticker === "ZZZZ")?.unsupported, true);
  assert.ok(rows.find(row => row.ticker === "ZZZZ")?.warnings.some(w => /Unavailable/i.test(w)));
});

test("column OCR keeps every covered ticker and marks names Intrisal does not cover unavailable", () => {
  const rows = importLib.extractHoldingsFromColumnOcrText([
    "AAPL Apple",
    "MSFT Microsoft",
    "SHOP Shopify",
    "ZZZZ Not Covered",
    "Open Qty",
    "12.5",
    "8",
    "4",
    "9",
    "Avg Price",
    "190.25",
    "380.00",
    "98.10",
    "10.00",
    "Price",
    "210.00",
    "400.00",
    "110.00",
    "11.00",
    "Mkt Value",
    "2625.00",
    "3200.00",
    "440.00",
    "99.00",
  ].join("\n"));
  assert.deepEqual(rows.map(row => row.ticker).sort(), ["AAPL", "MSFT", "SHOP", "ZZZZ"]);
  assert.equal(rows.find(row => row.ticker === "ZZZZ")?.unsupported, true);
  assert.equal(rows.find(row => row.ticker === "SHOP")?.shares, 4);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
});

test("a unique company name is kept when the ticker text is missing", () => {
  const rows = importLib.extractHoldingsFromOcrText("Shopify\n4 shares\nMarket value $440.00\nAverage cost $98.10");
  assert.equal(rows.find(row => row.ticker === "SHOP")?.shares, 4);
  assert.equal(rows.find(row => row.ticker === "SHOP")?.avgCost, 98.1);
});

test("phone cards keep labeled share counts instead of market value", () => {
  const rows = importLib.extractHoldingsFromOcrText([
    "AAPL",
    "$2,625.00",
    "12.5 shares",
    "MSFT",
    "$3,200.00",
    "8 shares",
    "VFV",
    "$5,200.00",
    "40 shares",
    "QQQ",
    "$1,120.00",
    "2.25 shares",
  ].join("\n"));
  assert.deepEqual(rows.map(row => [row.ticker, row.shares]).sort(), [["AAPL", 12.5], ["MSFT", 8], ["QQQ", 2.25], ["VFV", 40]]);
});

test("a missing share count is recovered from price and market value", () => {
  const rows = importLib.extractHoldingsFromOcrText("SHOP shopify Bl 0 98.10 110.00 440.00");
  assert.equal(rows.find(row => row.ticker === "SHOP")?.shares, 4);
  assert.equal(rows.find(row => row.ticker === "SHOP")?.avgCost, 98.1);
});

test("average cost is not imported as Costco", () => {
  const rows = importLib.extractHoldingsFromOcrText("AAPL\nShares 12.3456\nAverage cost $190.20");
  assert.equal(rows.some(row => row.ticker === "COST"), false);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.2);
});

test("a card with a missed ticker stays separate from the next holding", () => {
  const ink = Array.from({ length: 220 }, () => 0);
  for (let y = 20; y < 44; y++) ink[y] = 30;
  for (let y = 48; y < 68; y++) ink[y] = 24;
  for (let y = 120; y < 144; y++) ink[y] = 30;
  for (let y = 148; y < 168; y++) ink[y] = 24;
  const bands = importLib.bandsFromInk(ink);
  assert.equal(bands.length, 2);
  assert.ok(bands[0].y1 < bands[1].y0);
  assert.equal(importLib.labeledShareMentions("AAPL\n12.5 shares\nMSFT\n8 shares\n2.25 shares"), 3);
});

test("average cost labels are not read as Broadcom", () => {
  const rows = importLib.extractHoldingsFromOcrLayout([
    ocrWord("Apple", 20, 20),
    ocrWord("AAPL", 20, 48), ocrWord("12.5", 70, 48), ocrWord("shares", 110, 48), ocrWord("$2,625.00", 200, 48),
    ocrWord("Avg", 20, 76), ocrWord("cost", 55, 76), ocrWord("$190.25", 100, 76),
    ocrWord("Microsoft", 20, 120),
    ocrWord("MSFT", 20, 148), ocrWord("8", 70, 148), ocrWord("shares", 100, 148), ocrWord("$3,200.00", 200, 148),
    ocrWord("Avg", 20, 176), ocrWord("cost", 55, 176), ocrWord("$380.00", 100, 176),
  ]);
  assert.equal(rows.some(row => row.ticker === "AVGO"), false);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
  assert.equal(rows.find(row => row.ticker === "MSFT")?.avgCost, 380);
});

test("two-line Webull headers keep quantity instead of market value", () => {
  const rows = importLib.extractHoldingsFromOcrLayout([
    ocrWord("Mkt", 140, 8), ocrWord("Value", 175, 8), ocrWord("Last", 280, 8),
    ocrWord("Symbol", 10, 28), ocrWord("Qty", 150, 28), ocrWord("Avg", 270, 28), ocrWord("Price", 305, 28),
    ocrWord("AAPL", 10, 56), ocrWord("2,625.00", 145, 56), ocrWord("210.00", 280, 56),
    ocrWord("Apple", 10, 76), ocrWord("12.5", 150, 76), ocrWord("190.25", 280, 76),
  ]);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
});

test("Questrade percent and S&P 500 are not share counts", () => {
  const words = [
    ocrWord("Symbol", 10, 10), ocrWord("Open", 120, 10), ocrWord("Qty", 160, 10),
    ocrWord("Closed", 230, 10), ocrWord("Qty", 280, 10),
    ocrWord("Avg", 340, 10), ocrWord("Price", 370, 10),
    ocrWord("Price", 450, 10), ocrWord("Mkt", 520, 10), ocrWord("Value", 555, 10),
    ocrWord("%", 640, 10, 12), ocrWord("Port", 656, 10),
    ocrWord("VFV", 10, 40), ocrWord("Vanguard", 42, 40, 52), ocrWord("S&P", 96, 40, 22), ocrWord("500", 118, 40, 22),
    ocrWord("40", 145, 40), ocrWord("0", 250, 40),
    ocrWord("125.40", 345, 40), ocrWord("130.00", 450, 40), ocrWord("5,200.00", 530, 40), ocrWord("12.4%", 650, 40),
  ];
  const rows = importLib.extractHoldingsFromOcrLayout(words);
  assert.equal(rows.find(row => row.ticker === "VFV")?.shares, 40);
  assert.equal(rows.find(row => row.ticker === "VFV")?.avgCost, 125.4);
  assert.equal(importLib.matchCoveredTicker("o"), null);
});

test("TD average cost stays the unit cost when market price is absent", () => {
  const rows = importLib.extractHoldingsFromOcrLayout([
    ocrWord("Symbol", 10, 10), ocrWord("Quantity", 120, 10), ocrWord("Average", 220, 10), ocrWord("Cost/Unit", 280, 10, 70),
    ocrWord("Book", 400, 10), ocrWord("Value", 440, 10), ocrWord("Market", 520, 10), ocrWord("Value", 575, 10),
    ocrWord("AAPL", 10, 40), ocrWord("Apple", 50, 40), ocrWord("12.5", 140, 40),
    ocrWord("190.25", 250, 40), ocrWord("2,378.12", 420, 40), ocrWord("2,625.00", 540, 40),
  ]);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
});

test("aligned TD text keeps VFV shares when the name includes S&P 500", () => {
  const rows = importLib.extractHoldingsFromAlignedOcrText([
    "Symbol                           Quantity                     Average Cost/Unit                          Book Value                           Market Value",
    "AAPL Apple                  12.5                             190.25                                             2,378.12                                2,625.00",
    "VFV Vanguard S&P 500 40                              125.40                                          5,016.00                              5,200.00",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "VFV")?.shares, 40);
  assert.equal(rows.find(row => row.ticker === "VFV")?.avgCost, 125.4);
});

test("TD text keeps average cost instead of a scaled market value", () => {
  const rows = importLib.extractHoldingsFromOcrText([
    "Symbol Quantity Average Cost/Unit Book Value Market Value",
    "AAPL Apple 12.5 190.25 2,378.12 2,625.00",
    "MSFT Microsoft 8 380.00 3,040.00 3,200.00",
    "VFV Vanguard S&P 500 40 125.40 5,016.00 5,200.00",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, 190.25);
  assert.equal(rows.find(row => row.ticker === "MSFT")?.avgCost, 380);
  assert.equal(rows.find(row => row.ticker === "VFV")?.shares, 40);
  assert.equal(rows.find(row => row.ticker === "VFV")?.avgCost, 125.4);
});

test("a damaged NVDA average is not scaled into 125", () => {
  const rows = importLib.extractHoldingsFromOcrText('NVDA "Wo 325 0 1250 140.00 455.00');
  assert.equal(rows.find(row => row.ticker === "NVDA")?.shares, 3.25);
  assert.notEqual(rows.find(row => row.ticker === "NVDA")?.avgCost, 125);
});

test("a lowercase header letter is not ticker P", () => {
  assert.equal(importLib.matchCoveredTicker("p"), null);
  const rows = importLib.extractHoldingsFromOcrText("p Mkt Value Last\nAAPL 12.5 shares");
  assert.equal(rows.some(row => row.ticker === "P"), false);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 12.5);
});

test("a multi-account holdings table keeps quantity, account, and marks uncovered funds unavailable", () => {
  const rows = importLib.extractHoldingsFromOcrLayout([
    ocrWord("Holdings", 10, 10, 70), ocrWord("Account", 160, 10), ocrWord("Currency", 250, 10),
    ocrWord("Acc.", 340, 10, 28), ocrWord("allocation", 370, 10, 64),
    ocrWord("Quantity", 470, 10), ocrWord("Price", 560, 10),
    ocrWord("Today's", 640, 10, 48), ocrWord("return", 690, 10, 42),
    ocrWord("Total", 780, 10, 36), ocrWord("value", 818, 10, 36),
    ocrWord("All-time", 890, 10, 52), ocrWord("return", 944, 10, 42),
    ocrWord("AMZN", 10, 40), ocrWord("Amazon.com", 50, 40, 70), ocrWord("TFSA", 160, 40), ocrWord("USD", 250, 40),
    ocrWord("19.92%", 350, 40), ocrWord("142198", 480, 40), ocrWord("$259.32", 555, 40),
    ocrWord("+$128.40", 650, 40), ocrWord("3.61%", 720, 40), ocrWord("$3,687.48", 790, 40),
    ocrWord("$36.46", 900, 40), ocrWord("1.00%", 960, 40),
    ocrWord("AMZN", 10, 70), ocrWord("Amazon.com", 50, 70, 70), ocrWord("Non-registered", 150, 70, 90), ocrWord("USD", 250, 70),
    ocrWord("7.84%", 350, 70), ocrWord("6.9292", 480, 70), ocrWord("$259.32", 555, 70),
    ocrWord("$1,796.88", 790, 70), ocrWord("$55.01", 900, 70), ocrWord("3.16%", 960, 70),
    ocrWord("GOLL", 10, 100), ocrWord("TFSA", 160, 100), ocrWord("23.5115", 480, 100), ocrWord("$61.89", 555, 100), ocrWord("$1,455.13", 790, 100),
    ocrWord("-$94.49", 900, 100), ocrWord("-6.10%", 960, 100),
    ocrWord("MSFT", 10, 130), ocrWord("FHSA", 160, 130), ocrWord("1.9663", 480, 130), ocrWord("$440.79", 555, 130), ocrWord("$866.73", 790, 130),
    ocrWord("-$2.22", 900, 130), ocrWord("-0.26%", 960, 130),
  ]);
  const kept = rows.filter(row => !row.unsupported);
  const average = (value, change, shares) => Math.round(((value - change) / shares) * 10000) / 10000;
  assert.deepEqual(kept.map(row => [row.ticker, row.shares, row.account, row.avgCost]).sort(), [
    ["AMZN", 6.9292, "Non-registered", average(1796.88, 55.01, 6.9292)],
    ["AMZN", 14.2198, "TFSA", average(3687.48, 36.46, 14.2198)],
    ["MSFT", 1.9663, "FHSA", average(866.73, -2.22, 1.9663)],
  ].sort());
  assert.equal(kept.some(row => row.ticker === "GOLL"), false);
  assert.equal(rows.find(row => row.ticker === "GOLL")?.unsupported, true);
  assert.ok(rows.find(row => row.ticker === "GOLL")?.warnings.some(w => /Unavailable/i.test(w)));
  assert.notEqual(kept.find(row => row.ticker === "AMZN" && row.account === "TFSA")?.avgCost, 259.32);
});

test("all-time return fills average price and today's return does not", () => {
  const average = (value, change, shares) => Math.round(((value - change) / shares) * 10000) / 10000;
  const rows = importLib.extractHoldingsFromOcrText([
    "Holdings Account Currency Acc. allocation Quantity Price Today's return Total value All-time return",
    "AMZN Amazon.com Inc. TFSA USD 19.92% 14.2198 $259.32 +$128.40 3.61% $3,687.48 $36.46 1.00%",
    "META Meta Platforms Inc. TFSA USD 39.32% 10.3543 $702.84 +$258.08 3.68% $7,277.36 $857.96 13.37%",
    "MSFT Microsoft Corp. TFSA USD 17.18% 7.214 $440.79 +$133.46 4.39% $3,179.86 -$468.38 -12.84%",
    "NVDA NVIDIA Corp Non-registered USD 66.14% 109.6054 $138.22 +$1,637.52 12.12% $15,149.80 -$1,106.67 -6.80%",
    "GOLL TFSA USD 7.85% 23.5115 $61.89 +$145.07 11.07% $1,455.13 -$94.49 -6.10%",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "AMZN")?.avgCost, average(3687.48, 36.46, 14.2198));
  assert.equal(rows.find(row => row.ticker === "META")?.avgCost, average(7277.36, 857.96, 10.3543));
  assert.equal(rows.find(row => row.ticker === "MSFT")?.avgCost, average(3179.86, -468.38, 7.214));
  assert.equal(rows.find(row => row.ticker === "NVDA")?.shares, 109.6054);
  assert.equal(rows.find(row => row.ticker === "NVDA")?.avgCost, average(15149.80, -1106.67, 109.6054));
  assert.equal(rows.find(row => row.ticker === "GOLL")?.unsupported, true);
  assert.notEqual(rows.find(row => row.ticker === "MSFT")?.avgCost, 440.79);

  const todayOnly = importLib.extractHoldingsFromOcrText([
    "Holdings Quantity Price Today's return Total value",
    "AMZN TFSA 14.2198 $259.32 +$128.40 3.61% $3,687.48",
  ].join("\n"));
  assert.equal(todayOnly.find(row => row.ticker === "AMZN")?.avgCost, null);

  const damaged = importLib.extractHoldingsFromOcrText([
    "Holdings Quantity Price Today's return Total value All-time return",
    "MSFT TFSA 7.214 $440.79 +$133.46 4.39% $3,179.86 -5463.30 -12.84%",
  ].join("\n"));
  const recovered = Math.round((3179.86 / (1 - 0.1284) / 7.214) * 10000) / 10000;
  assert.equal(damaged.find(row => row.ticker === "MSFT")?.avgCost, recovered);

  const repaired = importLib.extractHoldingsFromOcrText([
    "Holdings Quantity Price Today's return Total value All-time return",
    "MSFT TFSA 7.214 $440.79 +5133.46 4.38% $3,179.96 -5463,30 12.84%",
    "AMZN Non-registered 6.9292 $269.32 +562.57 3.64% $1,796.88 $55.01 3.46%",
    "META TFSA 10.3543 $702.84 +3268.08 3.68% $7,277.36 $357.96 13.37%",
    "MSFT FHSA 1.9663 $440.79 536.38 4.38% $866.73 52.22 0.26%",
  ].join("\n"));
  assert.equal(repaired.find(row => row.ticker === "MSFT" && row.account === "TFSA")?.avgCost, Math.round((3179.96 / (1 - 0.1284) / 7.214) * 10000) / 10000);
  assert.equal(repaired.find(row => row.ticker === "AMZN")?.avgCost, average(1796.88, 55.01, 6.9292));
  assert.equal(repaired.find(row => row.ticker === "META")?.avgCost, null);
  assert.equal(repaired.find(row => row.ticker === "MSFT" && row.account === "FHSA")?.avgCost, average(866.73, 2.22, 1.9663));

  const damagedPercent = importLib.extractHoldingsFromOcrText([
    "Holdings Quantity Price Today's return Total value All-time return",
    "META Non-registered 3.4991 $702.84 +587.22 3.68% $2,469.20 $359.74 AT.43%",
  ].join("\n"));
  assert.equal(damagedPercent.find(row => row.ticker === "META")?.avgCost, average(2469.20, 359.74, 3.4991));
});

test("a last price copied into market value does not turn 100 shares into 1", () => {
  const reconcile = load("holdingsImport/screenshot/reconcile");
  assert.equal(reconcile.recoverSharesFromPriceValue(100, 226.8, 226.8), 100);
  assert.equal(reconcile.recoverSharesFromPriceValue(14.2198, 259.32, 3687.48), 14.2198);
});

test("damaged and split IBKR position rows keep the Position quantity", () => {
  const damaged = importLib.extractHoldingsFromOcrText([
    "Instrument Last Change Position P&L",
    "AAPL ssoronms 226.80 -1.48 100 -152.00",
    "AAPL 1ssosonms 226.80 -1.48 100 -152.00",
    "AXP nyse 285.82 +0.27 200 65.00",
    "IBM nyse 211.35 +1.10 -100 -110.00",
    "PYPL nasoag.nms 84.67 +0.58 1.00K 570.00",
  ].join("\n"));
  assert.equal(damaged.find(row => row.ticker === "AAPL")?.shares, 100);
  assert.equal(damaged.find(row => row.ticker === "AXP")?.shares, 200);
  assert.equal(damaged.find(row => row.ticker === "PYPL")?.shares, 1000);
  assert.equal(damaged.some(row => row.ticker === "IBM" && !row.unsupported), false);

  const split = importLib.extractHoldingsFromOcrText([
    "Instrument",
    "Last",
    "Change",
    "Position",
    "P&L",
    "AAPL nasdag nms 226.80",
    "-1.48",
    "100",
    "-152.00",
    "ADBE nasdaq.nms 495.88",
    "-3.73",
    "300",
    "-1,101",
    "GOLL nyse 61.89",
    "23.5115",
  ].join("\n"));
  assert.equal(split.find(row => row.ticker === "AAPL")?.shares, 100);
  assert.equal(split.find(row => row.ticker === "ADBE")?.shares, 300);
  assert.equal(split.find(row => row.ticker === "GOLL")?.unsupported, true);
});

test("IBKR mobile positions keep shorts out and expand thousand shorthand", () => {
  const rows = importLib.extractHoldingsFromOcrText([
    "Instrument Last Change Position P&L",
    "AAPL NASDAQ.NMS 226.80 -1.48 100 -152.00",
    "AXP NYSE 285.82 +0.27 200 65.00",
    "IBM NYSE 211.35 +1.10 -100 -110.00",
    "META NASDAQ.NMS 562.20 +1.11 330 356.39",
    "PYPL NASDAQ.NMS 84.67 +0.58 1.00K 570.00",
    "PBI SMART C99.7220 $9K 0",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "AAPL")?.shares, 100);
  assert.equal(rows.find(row => row.ticker === "AXP")?.shares, 200);
  assert.equal(rows.find(row => row.ticker === "META")?.shares, 330);
  assert.equal(rows.find(row => row.ticker === "PYPL")?.shares, 1000);
  assert.equal(rows.find(row => row.ticker === "AAPL")?.avgCost, null);
  assert.equal(rows.some(row => row.ticker === "IBM" && !row.unsupported), false);
  assert.equal(rows.find(row => row.ticker === "PBI")?.unsupported, true);
});

test("phone holding cards keep share counts and do not treat market value as average cost", () => {
  const rows = importLib.extractHoldingsFromOcrText([
    "ASML $353.34 CAD",
    "9.0091 shares -$123.70 (-25.93%)",
    "DASH $167.64 USD",
    "1 share -$10.90 (-6.10%)",
    "NVDA $196.06",
    "0.655774 shares",
    "SPY $694.00",
    "0.234622 shares",
  ].join("\n"));
  const average = (value, change, shares) => Math.round(((value - change) / shares) * 10000) / 10000;
  assert.equal(rows.find(row => row.ticker === "ASML")?.shares, 9.0091);
  assert.equal(rows.find(row => row.ticker === "ASML")?.avgCost, average(353.34, -123.70, 9.0091));
  assert.equal(rows.find(row => row.ticker === "DASH")?.shares, 1);
  assert.equal(rows.find(row => row.ticker === "DASH")?.avgCost, average(167.64, -10.90, 1));
  assert.equal(rows.find(row => row.ticker === "NVDA")?.shares, 0.655774);
  assert.equal(rows.find(row => row.ticker === "NVDA")?.avgCost, null);
  assert.equal(rows.find(row => row.ticker === "SPY")?.shares, 0.234622);
  assert.equal(rows.find(row => row.ticker === "SPY")?.avgCost, null);
  assert.equal(importLib.matchCoveredTicker("Lin"), null);
  assert.equal(importLib.matchCoveredTicker("so"), null);
});

test("damaged holdings OCR keeps account rows and restores dropped quantity decimals", () => {
  const rows = importLib.extractHoldingsFromOcrText([
    "a AMZN Amazon.com inc. TFSA usp 19.92% 14.2198 $269.32 $3687.48",
    "8 AMZN Amazon.com inc. Non-registannd usp 184% 6.9292 $269.32 $1,796.58",
    "@ VETA Mata TFSA 10.3543 $702.84 $7211.98",
    "@ META Mata Non regfstersd 34991 $702.84 $2450.20",
    "NDA NVDA Cop Non registered 100.6064 $138.22 $15,140.90",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "AMZN" && row.account === "TFSA")?.shares, 14.2198);
  assert.equal(rows.find(row => row.ticker === "AMZN" && row.account === "Non-registered")?.shares, 6.9292);
  assert.equal(importLib.extractHoldingsFromOcrText("META Mata Nor-regfs tars 3.4991 $702.84 $2,469.29").find(row => row.ticker === "META")?.account, "Non-registered");
  assert.equal(rows.find(row => row.ticker === "META" && row.account === "TFSA")?.shares, 10.3543);
  assert.equal(rows.find(row => row.ticker === "META" && row.account === "Non-registered")?.shares, 3.4991);
  assert.equal(rows.find(row => row.ticker === "NVDA")?.shares, 109.6064);
  assert.equal(rows.find(row => row.ticker === "AMZN" && row.account === "TFSA")?.avgCost, null);
  assert.equal(rows.some(row => row.ticker === "NDAQ"), false);
});

test("screenshot preview combines the same ticker across accounts", () => {
  const extracted = importLib.extractHoldingsFromOcrText([
    "AMZN Amazon.com inc. TFSA 14.2198 $269.32 $3687.48",
    "AMZN Amazon.com inc. Non-registered 6.9292 $269.32 $1796.58",
    "META Meta TFSA 10.3543 $702.84 $7211.98",
    "META Meta Non-registered 3.4991 $702.84 $2450.20",
  ].join("\n"));
  const { rows } = importLib.buildImportPreview(extracted, []);
  assert.equal(rows.filter(row => row.ticker === "AMZN").length, 1);
  assert.equal(rows.find(row => row.ticker === "AMZN")?.shares, 14.2198 + 6.9292);
  assert.equal(rows.find(row => row.ticker === "AMZN")?.account, "Default");
  assert.equal(rows.filter(row => row.ticker === "META").length, 1);
  assert.equal(rows.find(row => row.ticker === "META")?.shares, 10.3543 + 3.4991);
});

test("mobile holdings cards fill average price from shares, value, and all-time gain", () => {
  const average = (value, change, shares) => Math.round(((value - change) / shares) * 10000) / 10000;
  const rows = importLib.extractHoldingsFromOcrText([
    "Holdings",
    "Stocks ETFs Crypto CAD USD",
    "XEQT $58,756.52 CAD",
    "1,363.5767 shares +$11,380.68 (+24.02%)",
    "NVDA $22,529.04 USD",
    "104.0026 shares +$7,708.91 (+52.02%)",
    "NVDA $10,549.53 CAD",
    "216.6228 shares +$1,817.98 (+20.82%)",
    "VFV $5,365.50 CAD",
    "30 shares +$1,009.20 (+23.17%)",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "XEQT")?.shares, 1363.5767);
  assert.equal(rows.find(row => row.ticker === "XEQT")?.avgCost, average(58756.52, 11380.68, 1363.5767));
  assert.equal(rows.find(row => row.ticker === "NVDA" && row.currency === "USD")?.avgCost, average(22529.04, 7708.91, 104.0026));
  assert.equal(rows.find(row => row.ticker === "NVDA" && row.currency === "CAD")?.avgCost, average(10549.53, 1817.98, 216.6228));
  assert.equal(rows.find(row => row.ticker === "NVDA" && row.currency === "CAD")?.shares, 216.6228);
  assert.equal(rows.find(row => row.ticker === "VFV")?.avgCost, average(5365.50, 1009.20, 30));
  const damaged = importLib.extractHoldingsFromOcrText([
    "woe NVDA $10,549.53 CAD",
    "216.6228 shares +51,817.98 (+ 20.82%)",
    "Vv VFV $5,365.50 CAD",
    "B= 30 shares +$1,009.20 (+23.17%)",
  ].join("\n"));
  assert.equal(damaged.find(row => row.ticker === "NVDA")?.avgCost, average(10549.53, 1817.98, 216.6228));
  assert.equal(damaged.find(row => row.ticker === "VFV")?.shares, 30);
  const repeated = importLib.buildImportPreview([
    { line: 1, ticker: "XEQT", shares: 1363.5767, avgCost: 34.7438, currency: "CAD", account: "Default", marketPrice: 43.09, marketValue: 58756.52, warnings: [], unsupported: false },
    { line: 2, ticker: "XEQT", shares: 1363.5767, avgCost: 34.7438, currency: null, account: "Default", marketPrice: 43.09, marketValue: 58756.52, warnings: [], unsupported: false },
  ], []);
  assert.equal(repeated.rows.length, 1);
  assert.equal(repeated.rows[0]?.shares, 1363.5767);
  const droppedDigit = importLib.extractHoldingsFromOcrText("XEQT $58,756.52 CAD\n1,.363.5767 shares +$11,380.68 (+24.02%)");
  assert.equal(droppedDigit.find(row => row.ticker === "XEQT")?.shares, 1363.5767);
  const sameValue = importLib.buildImportPreview([
    { line: 1, ticker: "XEQT", shares: 1363.5767, avgCost: 34.7438, currency: "CAD", account: "Default", marketPrice: 43.09, marketValue: 58756.52, warnings: [], unsupported: false },
    { line: 2, ticker: "XEQT", shares: 363.5767, avgCost: 130.3049, currency: "CAD", account: "Default", marketPrice: 161.61, marketValue: 58756.52, warnings: [], unsupported: false },
  ], []);
  assert.equal(sameValue.rows.length, 1);
  assert.equal(sameValue.rows[0]?.shares, 1363.5767);
  assert.equal(sameValue.rows[0]?.avgCost, 34.7438);
  assert.equal(importLib.detectScreenshotBroker([
    "Holdings",
    "Stocks ETFs Crypto CAD USD",
    "XEQT $58,756.52 CAD",
    "1,363.5767 shares +$11,380.68 (+24.02%)",
  ].join("\n")).id, "wealthsimple");
});

test("holdings cards calculate average price only when value, shares, gain, and percent agree", () => {
  const average = (value, change, shares) => Math.round(((value - change) / shares) * 10000) / 10000;
  const rows = importLib.extractHoldingsFromOcrText([
    "Holdings",
    "View All",
    "VT $204,569.73",
    "1,317 shares +59,445.94 +40.96%",
    "WMT $45,332.25",
    "362 shares +5,710.96 +14.41%",
    "META $41,615.38",
    "67 shares -5,328.74 -9.50%",
    "VOO $31,225.73",
    "45 shares +7,305.85 +30.54%",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "VT")?.shares, 1317);
  assert.equal(rows.find(row => row.ticker === "VT")?.avgCost, average(204569.73, 59445.94, 1317));
  assert.equal(rows.find(row => row.ticker === "WMT")?.avgCost, average(45332.25, 5710.96, 362));
  assert.equal(rows.find(row => row.ticker === "VOO")?.avgCost, average(31225.73, 7305.85, 45));
  assert.equal(rows.find(row => row.ticker === "META")?.shares, 67);
  assert.equal(rows.find(row => row.ticker === "META")?.avgCost, null);
  assert.equal(rows.find(row => row.ticker === "VT")?.currency, null);
  const split = importLib.extractHoldingsFromOcrText([
    "VT $204,569.73",
    "1,317 shares",
    "+59,445.94",
    "+40.96%",
  ].join("\n"));
  assert.equal(split.find(row => row.ticker === "VT")?.avgCost, average(204569.73, 59445.94, 1317));
});

test("uncovered holdings stay on the review as unavailable, and unreadable rows are unrecognizable", () => {
  const rows = importLib.extractHoldingsFromOcrText([
    "Holdings",
    "Stocks ETFs Crypto CAD USD",
    "XEQT $58,756.52 CAD",
    "1,363.5767 shares +$11,380.68 (+24.02%)",
    "ucu $1,240.00 CAD",
    "40 shares +$12.00 (+1.00%)",
    "RDDT $3,814.25 USD",
    "24,6351 shares -$1,342.28 (-26.03%)",
    "??? $980.50 USD",
    "12 shares -$4.00 (-0.40%)",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "XEQT")?.unsupported, false);
  assert.equal(rows.find(row => row.ticker === "UCU")?.unsupported, true);
  assert.ok(rows.find(row => row.ticker === "UCU")?.warnings.some(warning => /Unavailable/i.test(warning)));
  assert.equal(rows.find(row => row.ticker === "RDDT")?.shares, 24.6351);
  importLib.setPlatformHoldingTickers(["RDDT", "DRAM"]);
  assert.equal(importLib.reclassifyHoldingCoverage(rows.find(row => row.ticker === "RDDT")).unsupported, false);
  assert.equal(importLib.unavailableHoldingsMessage(["UCU", "ATX", "SKM"]), "UCU, ATX, and SKM are unavailable to add because they are not available on the platform.");
  importLib.setPlatformHoldingTickers([]);
  const unreadable = rows.find(row => row.warnings.some(warning => /Unrecognizable stock or ETF/i.test(warning)));
  assert.ok(unreadable);
  assert.equal(unreadable.unsupported, true);
  assert.equal(unreadable.shares, 12);

  const parsed = importLib.parseHoldingsCsv("Ticker,Shares\n,4\nRDDT,2\n");
  const normalized = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []).rows;
  assert.ok(normalized.find(row => !row.ticker || row.ticker === "")?.warnings.some(warning => /Unrecognizable stock or ETF/i.test(warning))
    || normalized.some(row => row.warnings.some(warning => /Unrecognizable stock or ETF/i.test(warning))));
  assert.equal(normalized.find(row => row.ticker === "RDDT")?.unsupported, true);
  importLib.setPlatformHoldingTickers(["RDDT"]);
  assert.equal(importLib.reclassifyHoldingCoverage(normalized.find(row => row.ticker === "RDDT")).unsupported, false);
  importLib.setPlatformHoldingTickers([]);
});

test("hedged CAD stock listings stay out of the import review", () => {
  const extracted = importLib.extractHoldingsFromOcrText([
    "Holdings",
    "Stocks ETFs Crypto CAD USD",
    "XEQT $58,756.52 CAD",
    "1,363.5767 shares +$11,380.68 (+24.02%)",
    "NVDA $22,529.04 USD",
    "104.0026 shares +$7,708.91 (+52.02%)",
    "NVDA $10,549.53 CAD",
    "216.6228 shares +$1,817.98 (+20.82%)",
    "VFV $5,365.50 CAD",
    "30 shares +$1,009.20 (+23.17%)",
    "RY $2,400.00 CAD",
    "20 shares +$80.00 (+3.45%)",
    "UCU $5,973.75 CAD",
    "1,162.208 shares -$5,735.90 (-48.98%)",
  ].join("\n"));
  const { rows } = importLib.buildImportPreview(extracted, [], { broker: "wealthsimple" });
  assert.equal(rows.find(row => row.ticker === "NVDA" && row.currency === "USD")?.unsupported, false);
  assert.equal(rows.find(row => row.ticker === "NVDA" && row.currency === "USD")?.shares, 104.0026);
  assert.equal(rows.find(row => row.ticker === "NVDA" && row.currency === "CAD")?.unsupported, true);
  assert.ok(rows.find(row => row.ticker === "NVDA" && row.currency === "CAD")?.warnings.includes(importLib.HEDGED_HOLDING));
  assert.equal(rows.find(row => row.ticker === "XEQT")?.unsupported, false);
  assert.equal(rows.find(row => row.ticker === "VFV")?.unsupported, false);
  assert.equal(rows.find(row => row.ticker === "RY")?.unsupported, false);
  assert.equal(rows.find(row => row.ticker === "UCU")?.unsupported, true);
  assert.equal(rows.find(row => row.ticker === "UCU")?.warnings.includes(importLib.HEDGED_HOLDING), false);
  assert.equal(
    importLib.hedgedHoldingsMessage(["NVDA"]),
    "The hedged NVDA holding is unavailable to add because hedged stocks are not available on the platform.",
  );

  const parsed = importLib.parseHoldingsCsv([
    "Account Name,Account Type,Symbol,Quantity,Currency,Market Price,Market Value,Book Value",
    "TFSA,TFSA,NVDA,10,USD,140,1400,1200",
    "TFSA,TFSA,NVDA,20,CAD,31,620,500",
    "TFSA,TFSA,AAPL,4,USD,210,840,800",
    "TFSA,TFSA,VFV,5,CAD,130,650,600",
  ].join("\n"));
  const csvRows = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []).rows;
  assert.equal(csvRows.find(row => row.ticker === "NVDA" && row.currency === "USD")?.unsupported, false);
  assert.equal(csvRows.find(row => row.ticker === "NVDA" && row.currency === "CAD")?.unsupported, true);
  assert.equal(csvRows.find(row => row.ticker === "AAPL")?.unsupported, false);
  assert.equal(csvRows.find(row => row.ticker === "VFV")?.unsupported, false);

  const converted = importLib.markHedgedHoldings([
    { line: 1, ticker: "ASML", shares: 9.0091, avgCost: 52.9, currency: "CAD", account: "Default", marketPrice: 39.22, marketValue: 353.34, warnings: [], unsupported: false, listingHint: "us" },
  ], { quotes: { ASML: 28.5 }, cadPerUsd: 1.37 });
  assert.equal(converted[0]?.unsupported, false);
  const cdr = importLib.markHedgedHoldings([
    { line: 1, ticker: "NVDA", shares: 216.6228, avgCost: 40.3, currency: "CAD", account: "Default", marketPrice: 48.7, marketValue: 10549.53, warnings: [], unsupported: false, listingHint: "us" },
  ], { quotes: { NVDA: 140.81 }, cadPerUsd: 1.37 });
  assert.equal(cdr[0]?.unsupported, true);
  assert.ok(cdr[0]?.warnings.includes(importLib.HEDGED_HOLDING));
});

test("mobile cards keep OPEN and restore dropped money decimals", () => {
  const average = (value, change, shares) => Math.round(((value - change) / shares) * 10000) / 10000;
  const rows = importLib.extractHoldingsFromOcrText([
    "Holdings",
    "NVDA $175.75 USD",
    "1 share +$76.55 (+77.16%)",
    "PLTR $146.45 USD",
    "1 share +$3.03 (+2.11%)",
    "UNH $2715USD",
    "0.0991 shares -$3.86 (-12.45%)",
    "OPEN $2.75 USD",
    "0.6024 shares +$0.40 (+17.18%)",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "NVDA")?.avgCost, average(175.75, 76.55, 1));
  assert.equal(rows.find(row => row.ticker === "PLTR")?.avgCost, average(146.45, 3.03, 1));
  assert.equal(rows.find(row => row.ticker === "UNH")?.shares, 0.0991);
  assert.equal(rows.find(row => row.ticker === "UNH")?.marketValue, 27.15);
  assert.equal(rows.find(row => row.ticker === "UNH")?.avgCost, average(27.15, -3.86, 0.0991));
  assert.notEqual(rows.find(row => row.ticker === "UNH")?.avgCost, 31292.4833);
  assert.equal(rows.find(row => row.ticker === "OPEN")?.shares, 0.6024);
  assert.equal(rows.find(row => row.ticker === "OPEN")?.avgCost, average(2.75, 0.40, 0.6024));
  assert.equal(rows.find(row => row.ticker === "OPEN")?.unsupported, true);
  assert.ok(rows.find(row => row.ticker === "OPEN")?.warnings.some(warning => /Unavailable/i.test(warning)));
  assert.equal(rows.some(row => row.ticker === "BW"), false);

  importLib.setPlatformHoldingTickers(["OPEN", "NVDA", "PLTR", "UNH"]);
  importLib.setPricedHoldingTickers(["NVDA", "PLTR", "UNH"]);
  const priced = importLib.reclassifyHoldingCoverage(rows.find(row => row.ticker === "OPEN"));
  assert.equal(priced.ticker, "OPEN");
  assert.equal(priced.shares, 0.6024);
  assert.equal(priced.unsupported, true);
  assert.ok(priced.warnings.some(warning => /Unavailable/i.test(warning)));
  assert.equal(importLib.reclassifyHoldingCoverage(rows.find(row => row.ticker === "NVDA")).unsupported, false);
  importLib.setPricedHoldingTickers(null);
  importLib.setPlatformHoldingTickers([]);

  const logoNoise = importLib.extractHoldingsFromOcrText([
    "BW OPEN $2.75 USD",
    "0.6024 shares +$0.40 (+17.18%)",
    "Ie) PLTR $146.45 USD",
    "1 share +$3.03 (+2.11%)",
  ].join("\n"));
  assert.equal(logoNoise.find(row => row.ticker === "OPEN")?.shares, 0.6024);
  assert.equal(logoNoise.find(row => row.ticker === "OPEN")?.avgCost, average(2.75, 0.40, 0.6024));
  assert.equal(logoNoise.find(row => row.ticker === "PLTR")?.shares, 1);
  assert.equal(logoNoise.some(row => row.ticker === "BW"), false);
  assert.equal(rows.some(row => row.warnings.some(warning => /Unrecognizable stock or ETF/i.test(warning))), false);

  const damagedReturn = importLib.extractHoldingsFromOcrText([
    "UNH $2715USD",
    "0.0991 shares -$386 (-12.45%)",
  ].join("\n"));
  assert.equal(damagedReturn.find(row => row.ticker === "UNH")?.avgCost, average(27.15, -3.86, 0.0991));

  const header = importLib.extractHoldingsFromOcrText([
    "Open Qty Avg Price",
    "AAPL 10 $190.00",
  ].join("\n"));
  assert.equal(header.some(row => row.ticker === "OPEN"), false);

  const accountTitle = importLib.extractHoldingsFromOcrText([
    "RR Cullinan",
    "NVDA $175.75 USD",
    "1 share +$76.55 (+77.16%)",
    "SQ $12.40 USD",
    "2 shares +$0.40 (+1.64%)",
  ].join("\n"));
  assert.equal(accountTitle.some(row => row.ticker === "RR"), false);
  assert.equal(accountTitle.find(row => row.ticker === "NVDA")?.shares, 1);
  assert.equal(accountTitle.find(row => row.ticker === "SQ")?.shares, 2);

  const damagedShares = importLib.extractHoldingsFromOcrText([
    "PLTR $146.45 USD",
    "{share +$3.03 (+2.11%)",
  ].join("\n"));
  assert.equal(damagedShares.find(row => row.ticker === "PLTR")?.shares, 1);
  assert.equal(damagedShares.find(row => row.ticker === "PLTR")?.avgCost, average(146.45, 3.03, 1));

  const logoShares = importLib.extractHoldingsFromOcrText([
    "NVDA $175.75 USD",
    "1 share +$76.55 (+77.16%)",
    "UNH $27.15 USD",
    "BW 0.0991 shares -$3.86 (-12.45%)",
    "OPEN $2.75 USD",
    "0.6024 shares +$0.40 (+17.18%)",
  ].join("\n"));
  assert.equal(logoShares.some(row => row.ticker === "BW"), false);
  assert.equal(logoShares.find(row => row.ticker === "UNH")?.shares, 0.0991);
  assert.equal(logoShares.find(row => row.ticker === "OPEN")?.shares, 0.6024);
  assert.equal(logoShares.find(row => row.ticker === "OPEN")?.unsupported, true);

  const phoneCards = importLib.extractHoldingsFromOcrText([
    "Holdings",
    "Stocks        ETFs",
    "a     AMZN                               $5,792.71USD",
    "= 21149 shares                   +$399.82 (+ 7.41%)",
    "(x)   GGLL                                    $98.31USD",
    "1.4761 shares                      +$0.95 (+ 0.98%)",
    "   META                              $10,199.57 USD",
    "iin     13.8534 shares              +$1,680.62 (+19.73%)",
    "sm MSFT                               $4,270.95 USD",
    "\"8 91803 shares                   -$246.24 (-5.45%)",
    "(x   MUU                                $5,038.19 USD",
    "«a 376.2652 shares            -$3,297.96 (-39.56%)",
    "a   NVDA                             $16,989.82 USD",
    "120.6064 shares                -$811.37 (-4.56%)",
  ].join("\n"));
  assert.equal(phoneCards.find(row => row.ticker === "META")?.shares, 13.8534);
  assert.equal(phoneCards.some(row => row.ticker === "LIN"), false);
  assert.equal(phoneCards.find(row => row.ticker === "NVDA")?.shares, 120.6064);
  assert.equal(phoneCards.find(row => row.ticker === "GGLL")?.shares, 1.4761);
  assert.equal(phoneCards.find(row => row.ticker === "MUU")?.shares, 376.2652);
  const repairedPhoneCards = importLib.repairImportedShareDecimals(phoneCards, {
    AMZN: 273.9,
    MSFT: 465.2,
    META: 736.2,
    NVDA: 140.9,
  });
  assert.equal(repairedPhoneCards.find(row => row.ticker === "AMZN")?.shares, 21.149);
  assert.equal(repairedPhoneCards.find(row => row.ticker === "MSFT")?.shares, 9.1803);
  assert.equal(repairedPhoneCards.find(row => row.ticker === "META")?.shares, 13.8534);
  assert.equal(repairedPhoneCards.find(row => row.ticker === "NVDA")?.shares, 120.6064);
  assert.equal(importLib.recoverDroppedShareDecimal(30, 5365.50, 178.85), 30);
  assert.equal(importLib.recoverDroppedShareDecimal(21149, 5792.71, 273.9), 21.149);
  assert.equal(importLib.recoverDroppedShareDecimal(91803, 4270.95, 465.2), 9.1803);
  const restoredShareWords = importLib.restoreShareDecimalsFromOcrWords([
    { text: "1.4761", confidence: 90, x0: 0, y0: 0, x1: 40, y1: 10, symbols: [
      { text: "1", x0: 0, x1: 15 }, { text: ".", x0: 16, x1: 20 }, { text: "4", x0: 22, x1: 36 },
    ] },
    { text: "shares", confidence: 90, x0: 50, y0: 0, x1: 90, y1: 10 },
    { text: "21149", confidence: 90, x0: 0, y0: 20, x1: 80, y1: 30, symbols: [
      { text: "2", x0: 0, x1: 25 }, { text: "1", x0: 28, x1: 57 }, { text: "1", x1: 72, x0: 58 },
      { text: "4", x0: 75, x1: 99 }, { text: "9", x0: 102, x1: 126 },
    ] },
    { text: "shares", confidence: 90, x0: 130, y0: 20, x1: 170, y1: 30 },
  ]);
  assert.equal(restoredShareWords.find(word => word.text.startsWith("21"))?.text, "21.149");
  assert.equal(importLib.shareCountFromReread("21149", "21.149 shares"), 21.149);
  assert.equal(importLib.shareCountFromReread("91803", "9.1803 shares"), 9.1803);
  assert.equal(importLib.shareCountFromReread("21149", "21149 shares"), null);
  assert.equal(importLib.shareCountFromReread("1000", "10.00 shares"), null);
  const gluedCurrency = importLib.extractHoldingsFromOcrText("AMZN $5,792.71USD\n21.149 shares +$399.62 (+7.41%)");
  assert.equal(gluedCurrency.find(row => row.ticker === "AMZN")?.currency, "USD");
  assert.equal(gluedCurrency.find(row => row.ticker === "AMZN")?.shares, 21.149);

  const logoLayout = importLib.extractHoldingsFromOcrLayout([
    ocrWord("BW", 12, 40), ocrWord("UNH", 52, 40), ocrWord("$27.15", 180, 40), ocrWord("USD", 230, 40),
    ocrWord("BW", 12, 64), ocrWord("0.0991", 52, 64), ocrWord("shares", 100, 64),
    ocrWord("OPEN", 52, 96), ocrWord("$2.75", 180, 96), ocrWord("USD", 230, 96),
    ocrWord("0.6024", 52, 118), ocrWord("shares", 110, 118),
  ]);
  assert.equal(logoLayout.some(row => row.ticker === "BW"), false);
  assert.equal(logoLayout.find(row => row.ticker === "UNH")?.shares, 0.0991);
  assert.equal(logoLayout.find(row => row.ticker === "OPEN")?.shares, 0.6024);
});

test("qty table keeps printed tickers, shares, and average cost", () => {
  const rows = importLib.extractHoldingsFromQtyCostTable([
    "Holdings Ccy Alloc Qty Avg cost Total All-time return",
    "AMD USD 14.89% 1.3209 $491.18 $563.77 -$85.03 -13.11%",
    "AMIX USD 0.02% 0.5747 $17.20 $0.60 -$9.28 -93.89%",
    "MU USD 5.47% 0.2755 $1,233.60 $206.93 -$132.92 -39.11%",
    "SOXL USD 0.90% 1 $267.00 $34.12 -$232.88 -87.22%",
    "VFV CAD 10.60% 3.1516 $179.95 $578.00 +$10.86 +1.92%",
  ].join("\n"));
  assert.equal(rows.find(row => row.ticker === "AMD")?.shares, 1.3209);
  assert.equal(rows.find(row => row.ticker === "AMD")?.avgCost, 491.18);
  assert.equal(rows.find(row => row.ticker === "MU")?.shares, 0.2755);
  assert.equal(rows.find(row => row.ticker === "MU")?.avgCost, 1233.6);
  assert.equal(rows.find(row => row.ticker === "VFV")?.shares, 3.1516);
  assert.equal(rows.find(row => row.ticker === "VFV")?.avgCost, 179.95);
  assert.equal(rows.find(row => row.ticker === "SOXL")?.shares, 1);
  assert.equal(rows.find(row => row.ticker === "AMIX")?.shares, 0.5747);
});

test("damaged table tickers are not completed into a different stock", () => {
  importLib.setPlatformHoldingTickers(["AMD", "MU", "SOXX", "COWZ", "WM", "VV", "VFV", "AAPL", "META"]);
  importLib.setPricedHoldingTickers(["AMD", "MU", "SOXX", "COWZ", "WM", "VV", "VFV", "AAPL", "META"]);
  try {
    assert.equal(importLib.matchCoveredTicker("SOX"), null);
    assert.equal(importLib.matchCoveredTicker("COW"), null);
    assert.equal(importLib.matchCoveredTicker("WV"), null);
    assert.equal(importLib.matchCoveredTicker("AAP1")?.ticker, "AAPL");
    const rows = importLib.extractHoldingsFromQtyCostTable([
      "Holdings Ccy Alloc Qty Avg cost Total All-time return",
      "AMD USD 14.89% 1.3209 $491.18 $563.77 -$85.03 -13.11%",
      "cow CAD 7.19% 0.0725117657 $6,895.43 $391.32 -$108.68 -21.74%",
      "sox USD 0.90% 1 $267.00 $34.12 -$232.88 -87.22%",
      "WV vev CAD 10.60% 3.1516 $179.95 $578.00 +$10.86 +1.92%",
    ].join("\n"));
    assert.equal(rows.some(row => row.ticker === "SOXX" || row.ticker === "VV" || row.ticker === "COWZ" || row.ticker === "WM" || row.ticker === "VFV"), false);
    assert.equal(rows.some(row => row.ticker === "SOX" || row.ticker === "COW" || row.ticker === "VEV"), false);
    assert.equal(rows.find(row => row.ticker === "AMD")?.avgCost, 491.18);
  } finally {
    importLib.setPlatformHoldingTickers([]);
    importLib.setPricedHoldingTickers(null);
  }
});

test("table crops keep the printed ticker beside currency and logo noise", () => {
  assert.deepEqual(importLib.cropTickerSymbols("NVDA USD"), ["NVDA"]);
  assert.deepEqual(importLib.cropTickerSymbols("V VFV ("), ["VFV"]);
  assert.deepEqual(importLib.cropTickerSymbols("© UMC US"), ["UMC"]);
  assert.deepEqual(importLib.cropTickerSymbols("# MU |"), ["MU"]);
  assert.deepEqual(importLib.cropTickerSymbols("nvoa USD"), []);
  assert.deepEqual(importLib.cropTickerSymbols("sox USD"), []);
  assert.equal(importLib.chooseCropTicker([
    { text: "NVDA USD", confidence: 77 },
    { text: "nvoa USD", confidence: 84 },
  ]), "NVDA");
  assert.equal(importLib.chooseCropTicker([
    { text: "V VFV (", confidence: 79 },
    { text: "VVFV", confidence: 0 },
  ]), "VFV");
  assert.equal(importLib.chooseCropTicker([
    { text: "SOXL USD", confidence: 79 },
    { text: "SOX", confidence: 40 },
  ]), "SOXL");
  assert.equal(importLib.chooseCropTicker([
    { text: "# MU |", confidence: 39 },
    { text: "#7 MU usD", confidence: 73 },
  ]), "MU");
  assert.equal(importLib.chooseCropTicker([
    { text: "VV", confidence: 40 },
  ]), null);
  assert.deepEqual(importLib.tableNumbersFromOcr("6 $28.25 $79.75 9"), {
    shares: 6,
    avgCost: 28.25,
    marketValue: 79.75,
    sharesText: "6",
    avgText: "28.25",
    totalText: "79.75",
  });
  assert.equal(importLib.tableNumbersFromOcr("3.1516 $179.95 $578.00")?.shares, 3.1516);
  assert.equal(importLib.tableNumbersFromOcr("0.2755 $1,233.60 $206.93 1")?.avgCost, 1233.6);
});

test("exchange-prefixed symbols normalize for any brokerage export", () => {
  const text = "Symbol,Quantity\nNASDAQ:AAPL,2\nTSE:VFV,10\n";
  const parsed = importLib.parseHoldingsCsv(text);
  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  assert.equal(rows.find(r => r.ticker === "AAPL")?.shares, 2);
  assert.ok(rows.some(r => r.ticker === "VFV"));
});
