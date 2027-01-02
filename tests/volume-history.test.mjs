import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { scratchDatabase } from "./scratch-database.mjs";

test("volume merges into yearly rows and stays private", async t => {
  const db = await scratchDatabase();
  t.after(() => db.close());
  const save = bars => db.query("select save_volume_history($1::jsonb)", [JSON.stringify(bars)]);
  const rows = async () => (await db.query(
    "select ticker,year,dates::text[] dates,volumes::text[] volumes from volume_history order by ticker,year")).rows;
  await db.exec("insert into tickers(ticker) values ('VOL')");
  await db.exec("set role service_role");
  await save([
    { ticker: "VOL", date: "2026-12-31", volume: 10 }, { ticker: "VOL", date: "2026-12-30", volume: 20 },
    { ticker: "VOL", date: "2026-12-25", volume: null },
  ]);
  await save([{ ticker: "VOL", date: "2026-12-31", volume: 15 }, { ticker: "VOL", date: "2027-01-04", volume: 30 }]);
  assert.deepEqual(await rows(), [
    { ticker: "VOL", year: 2026, dates: ["2026-12-30", "2026-12-31"], volumes: ["20", "15"] },
    { ticker: "VOL", year: 2027, dates: ["2027-01-04"], volumes: ["30"] },
  ]);
  // Highs and lows merge the same way, and a later volume-only save keeps them.
  await save([{ ticker: "VOL", date: "2026-12-31", volume: 15, high: 12.5, low: 11.5 }]);
  await save([{ ticker: "VOL", date: "2026-12-31", volume: 16 }]);
  assert.deepEqual((await db.query("select volumes::text[] volumes,highs,lows from volume_history where year=2026")).rows,
    [{ volumes: ["20", "16"], highs: [null, 12.5], lows: [null, 11.5] }]);
  await db.exec("reset role; set role anon");
  await assert.rejects(rows(), /permission denied/);
});

const require = createRequire(import.meta.url);
const ts = require("typescript");
function load(name, mocks = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)(id => mocks[id] ?? {}, exports);
  return exports;
}
const sessions = count => {
  const dates = [];
  for (let time = Date.parse("2020-01-01"); dates.length < count; time += 86_400_000) {
    const date = new Date(time);
    if (date.getUTCDay() % 6) dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
};

test("volume bars group long ranges and hide when volume is missing", () => {
  const { volumeBars } = load("volumeBars", { "@/lib/fiscalQuarter": { DAY_MS: 86_400_000 } });
  const daily = volumeBars(sessions(3), [5, null, 7]);
  assert.deepEqual([daily.days, daily.max, daily.bars.map(bar => [bar.start, bar.value])], [1, 7, [[0, 5], [2, 7]]]);

  const dates = sessions(300);
  const weekly = volumeBars(dates, dates.map((_, index) => index < 3 ? 10 : 20));
  assert.equal(weekly.days, 7);
  // January 1, 2020 was a Wednesday, so the first week holds three sessions.
  assert.deepEqual(weekly.bars.slice(0, 2).map(({ start, end, value }) => [start, end, value]), [[0, 2, 10], [3, 7, 20]]);

  const years = sessions(2600);
  assert.equal(volumeBars(years, years.map(() => 1)).days, 30);
  assert.equal(volumeBars(dates, dates.map((_, index) => index === 299 ? 1 : null)), null);
  assert.equal(volumeBars(dates, undefined), null);
});

test("volume profile spreads each day across its range and finds busy and thin prices", () => {
  const { volumeProfile, volumeLevels } = load("volumeProfile");
  const day = (low, high, volume, up = true) => ({ close: high, low, high, volume, up });
  const days = [...Array(12)].map(() => day(100, 110, 100)).concat([...Array(12)].map(() => day(114, 124, 100, false)));
  const profile = volumeProfile(days);
  const sum = key => profile.rows.reduce((total, row) => total + row[key], 0);
  assert.ok(Math.abs(sum("up") - 1200) < 1e-6 && Math.abs(sum("down") - 1200) < 1e-6);
  assert.ok(Math.abs(sum("share") - 1) < 1e-9);
  assert.deepEqual([profile.low, profile.high, profile.rows.length], [100, 124, 24]);
  assert.deepEqual(profile.zones.map(({ level, low, high }) => [level, low, high]).filter(zone => zone[0] === "low"), [["low", 110, 114]]);

  // Too few sessions with a range, or a flat price, gives no profile.
  assert.equal(volumeProfile(days.map((item, index) => index % 4 ? item : { ...item, high: null })), null);
  assert.equal(volumeProfile([...Array(20)].map(() => day(5, 5, 10))), null);
  // Cheap stocks still get round price steps.
  assert.equal(volumeProfile([...Array(20)].map((_, index) => day(1 + index * 0.01, 1.05 + index * 0.01, 10))).rows[0].high, 1.01);

  // The sparse edges of the range are not "low volume" areas.
  const levels = volumeLevels([1, 1, 12, 12, 12, 12, 12, 1, 1, 1, 12, 12, 12, 12, 12, 1, 1]);
  assert.deepEqual(levels.flatMap((level, row) => level === "high" ? [row] : []), [3, 4, 5, 11, 12, 13]);
  assert.deepEqual(levels.flatMap((level, row) => level === "low" ? [row] : []), [7, 8, 9]);
});
