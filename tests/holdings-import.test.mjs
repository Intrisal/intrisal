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
  assert.equal(rows.some(row => row.ticker === "ZZZZ"), false);
});

test("column OCR keeps every covered ticker and drops names Intrisal does not cover", () => {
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
  assert.deepEqual(rows.map(row => row.ticker).sort(), ["AAPL", "MSFT", "SHOP"]);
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

test("exchange-prefixed symbols normalize for any brokerage export", () => {
  const text = "Symbol,Quantity\nNASDAQ:AAPL,2\nTSE:VFV,10\n";
  const parsed = importLib.parseHoldingsCsv(text);
  const { rows } = importLib.normalizeParsedCsv(parsed, parsed.detected.mapping, []);
  assert.equal(rows.find(r => r.ticker === "AAPL")?.shares, 2);
  assert.ok(rows.some(r => r.ticker === "VFV"));
});
