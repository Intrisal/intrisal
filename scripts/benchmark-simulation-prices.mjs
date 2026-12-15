import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { performance } from "node:perf_hooks";
import { scratchDatabase } from "../tests/scratch-database.mjs";

const db = await scratchDatabase();
try {
  const symbols = Array.from({ length: 12 }, (_, i) => "BENCH" + i);
  await db.query("insert into public.tickers(ticker) select * from unnest($1::text[])", [symbols]);
  await db.query("insert into public.price_history(ticker,date,close,adjusted_close) " +
    "select symbol, date '2017-01-01' + n, 10 + n * .031, " +
    "case when n % 7 = 0 then null else 9 + n * .031 end " +
    "from unnest($1::text[]) as symbol cross join generate_series(1,2500) as n", [symbols]);

  async function legacy() {
    let calls = 0;
    const results = {};
    const started = performance.now();
    for (const ticker of symbols) {
      let before = null;
      const all = [];
      for (;;) {
        calls++;
        const page = (await db.query("select date::text,close,adjusted_close from public.price_history " +
          "where ticker=$1 and ($2::date is null or date < $2) order by date desc limit 1000", [ticker,before])).rows;
        all.push(...page);
        if (page.length < 1000 || all.length === 3000) break;
        before = page.at(-1).date;
      }
      all.reverse();
      results[ticker] = {
        ticker, dates: all.map(row => row.date), closes: all.map(row => row.adjusted_close ?? row.close),
        rawCloses: all.map(row => row.close),
      };
    }
    return { results, calls, ms: performance.now() - started };
  }

  async function batch() {
    const started = performance.now();
    const { rows } = await db.query("select ticker,dates::text[],closes::float8[] from public.audit_simulation_prices($1)", [symbols]);
    return { results: Object.fromEntries(rows.map(row => [row.ticker,row])), calls: 1, ms: performance.now() - started };
  }

  const baseline = await legacy();
  const updated = await batch();
  for (const [ticker, { rawCloses, ...series }] of Object.entries(baseline.results)) {
    assert.deepEqual(updated.results[ticker], series);
  }
  const rounds = { legacy: [], batch: [] };
  for (let i = 0; i < 7; i++) {
    rounds.legacy.push((await legacy()).ms);
    rounds.batch.push((await batch()).ms);
  }
  const median = times => times.sort((a,b) => a-b)[Math.floor(times.length / 2)].toFixed(1);
  const browserBytes = results => Object.values(results).reduce((bytes, series) => bytes + gzipSync(JSON.stringify(series)).length, 0);
  console.log(JSON.stringify({
    symbols: symbols.length, sessionsEach: 2500, dataParity: true,
    priceQueries: { legacy: baseline.calls, batch: updated.calls },
    rawJsonBytes: { legacy: Buffer.byteLength(JSON.stringify(baseline.results)), batch: Buffer.byteLength(JSON.stringify(updated.results)) },
    gzipBytes: { legacy: browserBytes(baseline.results), batch: gzipSync(JSON.stringify(updated.results)).length },
    localMedianMs: { legacy: median(rounds.legacy), batch: median(rounds.batch) },
  }, null, 2));
} finally {
  await db.close();
}
