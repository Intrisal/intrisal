import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { scratchDatabase } from "./scratch-database.mjs";

function load(name, overrides = {}) {
  const file = new URL("../" + name + ".ts", import.meta.url);
  const require = createRequire(file);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, path => {
    if (Object.hasOwn(overrides, path)) return overrides[path];
    if (path.startsWith("@/")) {
      if (path.endsWith(".json")) return createRequire(import.meta.url)("../" + path.slice(2));
      return load(path.slice(2), overrides);
    }
    return require(path);
  });
  return exports;
}

const { latestFilings, loadSnapshot, parseReport } = load("lib/thirteenF/filing");

test("each investor has consecutive quarterly holdings for Changes", () => {
  const read = createRequire(import.meta.url);
  const archive = read("../lib/thirteenF/history.json");
  const comparisons = read("../lib/thirteenF/comparisons.json");
  for (const cik of Object.keys(read("../lib/thirteenF/managers.json"))) {
    const [current, prior] = comparisons[cik] ?? archive[Number(cik)];
    const days = (Date.parse(current.date) - Date.parse(prior.date)) / 86400000;
    assert.ok(days >= 89 && days <= 92, cik);
    for (const report of [current, prior]) {
      const rows = report.positions.filter(row => !row.option);
      assert.ok(rows.length && rows.every(row => row.value > 0 && row.shares > 0), cik);
      assert.equal(new Set(rows.map(row => row.code)).size, rows.length, cik);
    }
  }
});
const { peerPortfolios } = load("lib/thirteenF/catalog");
const cik = "0001067983";
const original = {
  cik, form: "13F-HR", accession: "0000000001-25-000001",
  periodEnd: "2025-03-31", filedAt: "2025-05-05",
};
const amendment = {
  ...original, form: "13F-HR/A", accession: "0000000001-25-000002", filedAt: "2025-05-06",
};
const today = "2025-05-08";
const submissions = (...items) => ({ cik, filings: { recent: {
  form: items.map(r => r.form), filingDate: items.map(r => r.filedAt),
  reportDate: items.map(r => r.periodEnd), accessionNumber: items.map(r => r.accession),
} } });

// Synthetic SEC-shaped documents for reconciliation, eligibility, and amendment edge cases.
function document(filing, entries, type, number = 1) {
  const date = filing.periodEnd.split("-");
  const period = `${date[1]}-${date[2]}-${date[0]}`;
  return `<SEC-DOCUMENT>${filing.accession}.txt
FILED AS OF DATE: ${filing.filedAt.replaceAll("-", "")}
<XML><edgarSubmission><headerData><submissionType>${filing.form}</submissionType>
<filerInfo><liveTestFlag>LIVE</liveTestFlag><filer><credentials><cik>${cik}</cik></credentials></filer>
<periodOfReport>${period}</periodOfReport></filerInfo></headerData>
<formData><coverPage><reportCalendarOrQuarter>${period}</reportCalendarOrQuarter>
<isAmendment>${Boolean(type)}</isAmendment>${type ? `<amendmentNo>${number}</amendmentNo>
<amendmentInfo><amendmentType>${type}</amendmentType></amendmentInfo>` : ""}
<filingManager><name>Test</name></filingManager></coverPage>
<summaryPage><tableEntryTotal>${entries.length}</tableEntryTotal>
<tableValueTotal>${entries.reduce((s, e) => s + e[1], 0)}</tableValueTotal>
</summaryPage></formData></edgarSubmission></XML>
<XML><n:informationTable xmlns:n="http://www.sec.gov/edgar/document/thirteenf/informationtable">
${entries.map(([id, value, unit = "SH", option = "", title = "COM"]) => `<n:infoTable>
<n:nameOfIssuer>Test &amp; Example</n:nameOfIssuer><n:titleOfClass>${title}</n:titleOfClass>
<n:cusip>${id}</n:cusip><n:value>${value}</n:value>
<n:shrsOrPrnAmt><n:sshPrnamt>12</n:sshPrnamt><n:sshPrnamtType>${unit}</n:sshPrnamtType></n:shrsOrPrnAmt>
${option ? `<n:putCall>${option}</n:putCall>` : ""}</n:infoTable>`).join("")}
</n:informationTable></XML>`;
}

test("reconcile all rows before excluding derivatives, debt and non-share amounts; aggregate repeated CUSIPs", () => {
  const xml = document(original, [
    ["037833100", 15], ["037833100", 5], ["999999999", 80], ["037833100", 999, "SH", "Call"],
    ["037833100", 999, "SH", "Put"], ["123456789", 999, "PRN"], ["987654321", 999, "SH", "", "WARRANT"],
  ]);
  const positions = [...parseReport(original, xml).positions.values()];
  assert.deepEqual(positions, [["037833100", "Test & Example", 20], ["999999999", "Test & Example", 80]]);
  const snapshot = { ...original, accessions: [original.accession], positions };
  const [manager] = peerPortfolios([snapshot], today);
  assert.deepEqual(manager.holdings.map(h => [h.ticker, h.weight]), [["AAPL", 20], [null, 80]]);
  assert.deepEqual(peerPortfolios([{ ...snapshot, positions: [...positions, positions[0]] }], today), []);
  assert.deepEqual(peerPortfolios([snapshot], "2025-12-31"), []);
  for (const bad of [xml.replace("tableEntryTotal>7", "tableEntryTotal>6"), xml.replace("value>15", "value>14"),
    xml.replace(cik, "0000000002"), xml.replace("03-31-2025", "06-30-2025"),
    xml.replace("value>15", "value>1e2"), xml.replace("<n:infoTable>", "<!DOCTYPE bad><n:infoTable>"),
    xml.replace("</n:informationTable>", "")]) assert.throws(() => parseReport(original, bad));
});

test("use submission date, not period, for the Jan 2023 dollar-unit cutover", () => {
  for (const [filedAt, expected] of [["2022-11-14", 31000], ["2023-01-03", 31]]) {
    const filing = { ...original, periodEnd: "2022-09-30", filedAt };
    assert.equal(parseReport(filing, document(filing, [["037833100", 31]])).positions.get("037833100")[2], expected);
  }
});

test("select latest valid reporting period, not the latest amendment to an old quarter", () => {
  const earlier = { ...amendment, periodEnd: "2024-12-31" };
  assert.deepEqual(latestFilings(cik, submissions(earlier, original), today), [original]);
  for (const change of [{ periodEnd: "2025-03-30" }, { periodEnd: "2025-06-30" }, { filedAt: "2025-05-09" },
    { filedAt: "2025-04-31" }, { form: "13F-NT" }, { form: "13F-HR/A" }, { accession: "bad" }]) {
    assert.throws(() => latestFilings(cik, submissions({ ...original, ...change }), today));
  }
});

test("restatements replace, additions extend only the same quarter, overlapping or missing amendments fail closed", async () => {
  const request = (type, id, number = 1) => async url => {
    if (url.endsWith(".json")) return JSON.stringify(submissions(amendment, original));
    if (url.endsWith(original.accession + ".txt")) return document(original, [["037833100", 15]]);
    return document(amendment, [[id, 35]], type, number);
  };
  const replace = await loadSnapshot(request("RESTATEMENT", "037833100"), cik, [], today);
  assert.deepEqual(replace.positions, [["037833100", "Test & Example", 35]]);
  const add = await loadSnapshot(request("NEW HOLDINGS", "594918104"), cik, [], today);
  assert.deepEqual(add.positions.map(p => p[2]), [35, 15]);
  assert.equal(add.filedAt, amendment.filedAt);
  assert.ok(peerPortfolios([add], today)[0].url.endsWith(amendment.accession + "-index.htm"));
  for (const read of [request("NEW HOLDINGS", "037833100"), request("RESTATEMENT", "037833100", 2),
    request("UNKNOWN", "037833100")]) await assert.rejects(loadSnapshot(read, cik, [], today));
  const unchanged = await loadSnapshot(async url => {
    assert.ok(url.endsWith(".json"));
    return JSON.stringify(submissions(amendment, original));
  }, cik, add.accessions, today);
  assert.equal(unchanged, null);
});

test("bundled SEC reports have matching provenance, complete weights and exact, distinct stock classes", () => {
  const require = createRequire(import.meta.url);
  const { generated, verified } = require("../scripts/db_state_data/thirteen_f_coverage.json");
  const identifiers = require("../lib/thirteenF/identifiers.json").map;
  const reviewed = require("../lib/thirteenF/reviewed.json").map;
  const bundled = require("../lib/thirteenF/bundled.json");
  assert.equal(identifiers["02079K107"], "GOOG");
  assert.equal(identifiers["02079K305"], "GOOGL");
  assert.equal(identifiers["084670702"], "BRK.B");
  assert.equal(new Set(Object.values(identifiers)).size, Object.keys(identifiers).length);
  const catalog = peerPortfolios([], generated.slice(0, 10));
  assert.ok(verified.length >= 50);
  assert.equal(catalog.length, verified.filter(item => item.bundled).length);
  for (const manager of catalog) {
    const source = verified.find(item => item.cik === manager.cik);
    assert.equal(manager.periodEnd, source.periodEnd);
    assert.equal(manager.filedAt, source.filedAt);
    assert.equal(manager.holdings.length, source.positions);
    const snapshot = bundled.find(item => item.cik === manager.cik);
    assert.equal(snapshot.positions.filter(([id]) => identifiers[id]).length, source.mapped);
    assert.equal(manager.holdings.filter(h => h.ticker).length,
      snapshot.positions.filter(([id]) => identifiers[id] || reviewed[id]).length);
    assert.ok(manager.url.includes(source.accessions.at(-1)));
    assert.ok(manager.holdings.every(h => h.weight > 0 && h.weight <= 100));
    assert.ok(Math.abs(manager.holdings.reduce((sum, h) => sum + h.weight, 0) - 100) < 1e-8);
  }
});

test("catalog checks session, revocation, entitlement and budget before reading even the bundled data", async () => {
  let reads = 0;
  const { generated } = createRequire(import.meta.url)("../scripts/db_state_data/thirteen_f_coverage.json");
  const route = load("app/api/invest/peer-portfolios/route", {
    "@/lib/authSession": { getSessionFromCookieHeader: cookie => cookie && { sub: cookie } },
    "@/lib/sessionAccount": { readSessionAccount: ({ sub }) => {
      if (sub === "down") throw new Error("unavailable");
      return sub === "revoked" ? null : sub;
    } },
    "@/lib/billing": { hasProductEntitlement: account => account !== "expired" },
    "@/lib/productRequestBudget": { consumeProductBudget: id => id === "limited" ? 45 : 0 },
    "@/lib/adminData": { adminData: async () => { reads++; throw new Error("no migration yet"); } },
    "@/lib/thirteenF/catalog": { peerPortfolios: rows => peerPortfolios(rows, generated.slice(0, 10)) },
  });
  for (const [cookie, expected] of [["", 401], ["revoked", 401], ["expired", 403], ["limited", 429],
    ["down", 503], ["paid", 200]]) {
    const response = await route.GET(new Request("https://example.invalid", { headers: { cookie } }));
    assert.equal(response.status, expected);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    if (expected === 200) assert.ok((await response.json()).managers.length > 0);
  }
  assert.equal(reads, 1);
});

test("refresh resumes after checkpoints and stops on SEC throttling", async () => {
  const saves = [];
  class SecUnavailable extends Error {}
  const { GET } = load("app/api/cron/thirteen-f/route", {
    "@/lib/monitoredCron": { monitoredCron: (_job, work) => work },
    "@/lib/thirteenF/sec": { SecUnavailable, secReader: () => null },
    "@/lib/thirteenF/filing": { loadSnapshot: async (_read, id) => {
      assert.notEqual(id, cik);
      throw new SecUnavailable();
    } },
    "@/lib/adminData": { adminData: async (path, options) => {
      if (path === "rpc/audit_claim_delivery") return "claimed";
      if (path === "thirteen_f_portfolios") return [{ cik, checked_at: "2026-12-17T01:00:00Z" }];
      saves.push(options.body);
    } },
  });
  const response = await GET();
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { attempted: 1, updated: 0, errors: 1, paused: true, deferred: 7 });
  assert.equal(saves.length, 1);
  assert.equal(saves[0].p_failed, true);
  assert.equal(saves[0].p_snapshot, null);
});

test("isolated migration: service-only, retain last good report on failures or stale publications", async t => {
  const db = await scratchDatabase();
  t.after(() => db.close());
  const query = async (sql, args) => (await db.query(sql, args)).rows;
  const grants = await query(`select has_table_privilege('authenticated','public.thirteen_f_portfolios','select') as client,
    has_function_privilege('anon','public.save_thirteen_f_portfolio(text,jsonb,boolean)','execute') as anon,
    has_function_privilege('service_role','public.save_thirteen_f_portfolio(text,jsonb,boolean)','execute') as server`);
  assert.deepEqual(grants, [{ client: false, anon: false, server: true }]);
  await db.exec("set role service_role");
  const save = (data, failed) => query("select public.save_thirteen_f_portfolio($1,$2,$3)",
    [cik, data && JSON.stringify(data), failed]);
  const good = { cik, periodEnd: original.periodEnd, filedAt: original.filedAt,
    accessions: [original.accession], positions: [["037833100", "Apple", 10]] };
  await save(good, false);
  await save(null, true);
  assert.deepEqual(await query("select snapshot,failed from public.thirteen_f_portfolios"), [{ snapshot: good, failed: true }]);
  await save({ ...good, periodEnd: "2024-12-31", filedAt: "2025-06-01" }, false);
  await save(null, false);
  assert.deepEqual(await query("select snapshot,failed from public.thirteen_f_portfolios"), [{ snapshot: good, failed: false }]);
  await assert.rejects(save({ ...good, positions: [] }, false));
});

test("reviewed identifiers fill directory gaps with tracked tickers only", () => {
  const require = createRequire(import.meta.url);
  const reviewed = require("../lib/thirteenF/reviewed.json").map;
  const directory = require("../lib/thirteenF/identifiers.json").map;
  const tracked = new Set(readFileSync(new URL("../DB_TICKERS.csv", import.meta.url), "utf8")
    .split("\n").map(line => line.split(",")[0]));
  for (const [cusip, ticker] of Object.entries(reviewed)) {
    assert.match(cusip, /^[A-Z0-9]{9}$/);
    assert.ok(tracked.has(ticker), `${ticker} is not tracked`);
    assert.ok(!(cusip in directory), `${cusip} is already in the directory`);
  }
  assert.equal(reviewed["874039100"], "TSM");
  assert.equal(reviewed["N07059210"], "ASML");
});

test("untracked holdings get a display symbol without becoming tracked tickers", () => {
  const { generated } = createRequire(import.meta.url)("../scripts/db_state_data/thirteen_f_coverage.json");
  const holdings = peerPortfolios([], generated.slice(0, 10)).flatMap(manager => manager.holdings);
  assert.ok(holdings.some(h => !h.ticker && h.symbol));
  assert.ok(holdings.every(h => !(h.ticker && h.symbol)));
});
