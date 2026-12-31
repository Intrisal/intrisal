import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";
import { scratchDatabase } from "./scratch-database.mjs";

const { parseAsmlStatement } = require("../lib/asmlAdjustedEps.ts");
const { asmlHistory, asmlSnapshot } = require("../lib/asmlFundamentals.ts");
const { appendQuarter, nextAsmlSnapshot } = require("../lib/foreignRefresh.ts");
const { parseQuarter, nextQuarter } = require("../lib/foreignQuarter.ts");
const store = require("../lib/stockStore.ts");
process.env.SUPABASE_URL = "https://store.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
const filed = "2027-01-27";
const accession = "0001628280-27-000001";
const end = "2026-12-31";
const header = "Dec 31, Mar 29, Jun 28, Sep 27, Dec 31, (Unaudited, €, in millions) 2025 2026 2026 2026 2026";
const five = n => Array(5).fill(n).join(" ");
const statement = `US GAAP Three months ended ${header} Net system sales
 Total net sales ${five(12000)} Total cost of sales ${five("(5300)")} Gross profit ${five(6700)}
 Income from operations ${five(5100)} Interest and other, net ${five(20)}
 Income before income taxes ${five(5120)} Income tax expense ${five("(1120)")}
 Net income ${five(4000)} Diluted net income per ordinary share ${five(10)}
 Weighted average number of ordinary shares (in millions): Basic ${five(399)} Diluted ${five(400)}
 ${header} Assets Cash and cash equivalents ${five(8000)} Short-term investments ${five(700)}
 Total assets ${five(50000)}
 ${header} Long-term debt ${five(2200)} Total liabilities ${five(30000)}
 Total shareholders' equity ${five(20000)} Total liabilities and shareholders' equity ${five(50000)}
 ${header} Net cash provided by (used in) operating activities ${five("(150)")}
 Cash flows from investing activities Purchase of property, plant and equipment ${five("(420)")}
 ${header} Cash and cash equivalents at end of the period ${five(8000)} End`;

test("ASML rejects incomplete, wrong-unit, stale and inconsistent statements", () => {
  assert.equal(parseAsmlStatement(statement, filed).cfo, -150);
  for (const changed of [statement.replace("Total assets 50000 50000 50000 50000 50000", "Total assets 50000 50000 50000 50000 60000"),
    statement.replace("in millions", "in thousands"), statement.replace("Gross profit", "Gross margin"),
    statement.replace("Dec 31, Mar", "Oct 31, Mar"), statement.replace("US GAAP", "IFRS")])
    assert.equal(parseAsmlStatement(changed, filed), null);
  assert.equal(parseAsmlStatement(statement, "2027-05-15"), null);
});

test("ASML new filing updates history, filing date, balance, ratios and trailing flows once", async t => {
  const edgar = require("../lib/edgar.ts");
  const fx = require("../lib/fundamentalsFx.ts");
  t.mock.method(edgar, "listAsmlEarningsFilings", async () => [{ accession, filed }]);
  t.mock.method(edgar, "secFetch", async url => new Response(url.endsWith("-index.html") ?
    '<tr><td>EX-99.3</td><td><a href="/Archives/edgar/data/937966/000162828027000001/financial.htm">report</a></td></tr>' : statement));
  t.mock.method(fx, "loadUsdSpotRates", async () => () => 1.2);
  t.mock.method(fx, "loadUsdFlowRates", async () => () => 1.1);
  t.mock.method(Date, "now", () => Date.parse(filed));
  const previous = asmlSnapshot({ balances: {} });
  const updated = await nextAsmlSnapshot(previous);
  assert.equal(updated.revenue.ends.length, previous.revenue.ends.length + 1);
  assert.equal(updated.dilutedEps.values.at(-1), 11);
  assert.equal(updated.cashBillions, 9.6);
  assert.equal(updated.balances[end].sharesEstimated, true);
  assert.equal(updated.freeCashFlow.values.at(-1), -0.627);
  const history = asmlHistory(updated);
  assert.deepEqual(history.asmlFilings.at(-1), {date:end, filed});
  assert.equal(history.asmlRatios(updated, null, true).grossMargin.ends.at(-1), end);
  assert.ok(history.asmlTrailing(end).grossProfit > 0);
  assert.equal(await nextAsmlSnapshot(updated), null);

  const legacy = { balances: {}, revenue: { ends: ["2026-09-27"], values: [45.0116] } };
  let saved = legacy;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.hostname, "store.invalid");
    if (options.method === "PATCH") saved = JSON.parse(options.body).edgar_snapshot;
    return Response.json([{ ticker: "ASML", edgar_snapshot: saved }]);
  });
  await store.saveForeignSnapshot({ticker:"ASML", cik:937966}, updated);
  assert.deepEqual(saved.revenue, legacy.revenue);
  const loaded = (await store.readTicker("ASML")).edgar_snapshot;
  assert.equal(loaded.lastReportEnd, end);
  assert.equal(loaded.filingAccession, accession);
  assert.deepEqual(loaded.freeCashFlow, updated.freeCashFlow);
  assert.deepEqual((await store.readIndexedFinancialFilings("ASML")).at(-1), {date:end, filed});
  t.mock.method(fx, "loadUsdSpotRates", async () => null);
  await assert.rejects(nextAsmlSnapshot(previous), /EUR\/USD/);
});

const table = rows => "<table>" + rows.map(row => "<tr><td>" + row.split("|").join("</td><td>") + "</td></tr>").join("") + "</table>";
const bank = table(["As at and for the three months ended", "(Unaudited)|October 312026|July 312026", "Operating results ($ millions)",
  "Total revenue|10,172|10,535", "Income tax expense|837|947", "Net income|2,778|2,953", "Diluted earnings per share ($)|2.15|2.27"]);
const quarter = parseQuarter("BNS", bank, "2026-10-31");
const empty = { ends: [], values: [] };
const previous = { ticker:"BNS", cik:9631, entityName:"Bank of Nova Scotia", reportingCurrency:"CAD",
  revenue:{ends:["2026-07-31"],values:[10.535]}, dilutedEps:empty, operatingIncome:empty,
  tax:empty, pretax:empty, freeCashFlow:empty, balances:{} };
const filing = { accession:"0001193125-26-484394", filed:"2026-12-02" };

test("a bank quarter must be the next fiscal period and cannot be replayed", () => {
  assert.deepEqual(quarter,{revenue:10.172, pretax:3.615, tax:0.837, dilutedEps:2.15});
  assert.equal(nextQuarter("2026-10-31"),"2027-01-31");
  assert.equal(parseQuarter("BNS", bank, "2026-07-31"), null);
  const next = appendQuarter(previous, "2026-10-31", filing, quarter);
  assert.throws(() => appendQuarter(next, "2026-10-31", filing, quarter));
  assert.throws(() => appendQuarter(previous, "2027-01-31", filing, quarter));
});

test("BNS inserts one new quarter through the real database triggers and rejects a stale writer", async t => {
  const db = await scratchDatabase();
  t.after(() => db.close());
  await db.query("insert into tickers (ticker,cik,edgar_snapshot) values ('BNS',9631,$1)", [previous]);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.hostname,"store.invalid");
    assert.equal(url.searchParams.get("edgar_fetched_at"),"is.null");
    const body=JSON.parse(options.body);
    const res=await db.query("update tickers set edgar_snapshot=$1,edgar_fetched_at=$2 where ticker='BNS' and edgar_fetched_at is null returning edgar_snapshot", [body.edgar_snapshot,body.edgar_fetched_at]);
    return Response.json(res.rows);
  });
  const next = appendQuarter(previous, "2026-10-31", filing, quarter);
  await store.saveForeignSnapshot(previous, next);
  await assert.rejects(store.saveForeignSnapshot(previous, next), /verify/);
  const result = await db.query("select revenue,diluted_eps from fundamentals_quarterly where ticker='BNS' order by quarter");
  assert.deepEqual(result.rows.map(r=>Number(r.revenue)),[10.535,10.172]);
  assert.equal(Number(result.rows[1].diluted_eps),2.15);
});

test("PDD keeps RMB, USD and listed ADS columns separate", () => {
  const data = "<DOCUMENT><TYPE>EX-99.1 Amounts in millions of RMB and US$ " + table([
    "For the three months ended September 30,", "2025|2026", "RMB|RMB|US$",
    "Revenues|108,277|108,341|16,159", "Operating profit|25,026|31,164|4,647",
    "Profit before income tax and share of results of equity investees|33,277|36,075|5,380",
    "Share of results of equity investees|37|36|5", "Income tax expenses|(3,987)|(6,570)|(980)",
    "Net income|29,327|29,541|4,405", "-Diluted|4.93|5.01|0.75",
    "Earnings per ADS (4 ordinary shares equals 1 ADS):", "-Diluted|19.70|20.04|2.99",
  ]) + "</DOCUMENT>";
  const parse = text => parseQuarter("PDD", text, "2026-09-30");
  assert.deepEqual(parse(data), { revenue:108.341, operatingIncome:31.164, dilutedEps:20.04, pretax:36.075, tax:6.57 });
  assert.equal(parse(data.replace("4 ordinary", "2 ordinary")),null);
  assert.equal(parse(data.replace("29,541", "30,541")),null);
});

test("SHEL handles percentage columns and excludes year-to-date cash flow", () => {
  const data = table(["Q3 2026|Q2 2026|Q3 2025|%", "21,043|21,432|12,207|72|Cash flow from operating activities|48,538",
    "7,922|4,237|4,907|Cash capital expenditure|16,361", "Quarters|$ million|Nine months", "Q3 2026|Q2 2026|Q3 2025",
    "92,848|94,664|68,153|Revenue1", "17,985|15,754|7,924|Income/(loss) before taxation",
    "5,840|4,949|2,504|Taxation charge/(credit)", "12,145|10,805|5,420|Income/(loss) for the period",
    "2.13|1.92|0.90|Diluted earnings per share"]);
  assert.deepEqual(parseQuarter("SHEL", data, "2026-09-30"), {
    revenue:92.848, dilutedEps:2.13, pretax:17.985, tax:5.84, freeCashFlow:13.121,
  });
});

test("TSM Q4 subtracts nine months, takes EPS from Q4 and converts five shares per ADS", () => {
  const { parseTsm } = require("../lib/foreignQuarter.ts");
  const prior = table(["In thousands of New Taiwan dollars", "September 30, 2025",
    "For the Three Months Ended September 30|For the Nine Months Ended September 30",
    "2025|2024|2025|2024","Amount|%|Amount|%|Amount|%|Amount|%",
    "NET REVENUE (Note 1)|989918318|100|759692143|100|2762963851|100",
    "INCOME FROM OPERATIONS|500684818|51|360766289|47|1371189264|50",
    "INCOME BEFORE INCOME TAX|525369023|53|384186852|51|1449299639|52",
    "INCOME TAX EXPENSE|73613661|7|59106682|8|239318192|8",
    "NET INCOME|451755362|46|325080170|43|1209981447|44",
    "Net cash generated by operating activities|1549466838","Property, plant and equipment|(915504525)"]);
  const annual = table(["In thousands of New Taiwan dollars", "December 31, 2025","2025|2024","Amount|%|Amount|%",
    "NET REVENUE (Note 1)|3809054272","INCOME FROM OPERATIONS|1936091677",
    "INCOME BEFORE INCOME TAX|2041662840","INCOME TAX EXPENSE|326266060","NET INCOME|1715396780",
    "Diluted earnings per share|66.25","Net cash generated by operating activities|2274975625",
    "Property, plant and equipment|(1272410529)","BALANCE, DECEMBER 31, 2025|25932524",
    "Cash and cash equivalents (Note 6)|2767856402","Financial assets at fair value through profit or loss (Note 7)|100",
    "Financial assets at fair value through other comprehensive income (Note 8)|175692690",
    "Financial assets at amortized cost (Note 9)|124945519","Long-term liabilities - current portion|136925710",
    "Bonds payable (Notes 17 and 30)|856227503","Long-term bank loans (Notes 18 and 30)|39834496"]);
  const release = table(["4Q25Amounta|4Q24Amount","Net sales|1,046,090","EPS (NT$)|19.50b"]);
  const result = parseTsm(annual,"2025-12-31",prior,release);
  assert.equal(result.revenue,1046.090421);
  assert.equal(result.dilutedEps,19.5);
  assert.equal(result.freeCashFlow,368.602783);
  assert.equal(result.balance.shares,5.1865048);
  assert.equal(parseTsm(annual,"2025-12-31",prior),null);
  assert.equal(parseTsm(annual,"2025-12-31",undefined,release),null);
});
