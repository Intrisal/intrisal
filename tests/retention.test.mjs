import test from "node:test";
import assert from "node:assert/strict";
import { scratchDatabase } from "./scratch-database.mjs";

test("retention preserves historical inputs and ratings and retries safely", async t => {
  const db = await scratchDatabase();
  t.after(() => db.close());
  const query = async sql => (await db.query(sql)).rows;
  await db.exec(`insert into tickers(ticker) values ('OLD'),('STALE');
    insert into price_history(ticker,date,close,adjusted_close) values
      ('OLD','2000-01-01',100.1234567890123,null),('OLD','2000-01-02',41,31),
      ('OLD','2000-01-03',33,null),('OLD','2011-01-03',51,44),
      ('STALE','2000-01-01',19,null),('STALE','2001-01-01',21,null);
    update current_stock_ratings set dirty_at=null,revision=5,valuation_revision=4,
      valuation_projection='{}' where ticker in ('OLD','STALE');
    insert into stock_valuation_read_models(ticker,revision,projection)
      values ('OLD',5,'{"daily":{"daily":[{"date":"2011-01-03"}]},"adjustedPe":{"daily":[]}}');`);
  const snapshot = () => query(`select market_price_blocks('OLD') prices,
    market_price_coverage() coverage,market_report_closes('{"OLD":"2000-01-01"}') report,
    market_quarter_dates('{"OLD":["2000-01-02"]}') quarters,
    (select closes from audit_simulation_prices(array['OLD'])) sim,
    (select revision from current_stock_ratings where ticker='OLD') revision`);
  const before = await snapshot();
  const run = () => query("select market_archive.maintain() result");
  await db.exec(`create function reject_archive() returns trigger language plpgsql as
    $$begin return null; end$$;
    create trigger fail before insert on market_archive.batches for each row execute function reject_archive()`);
  await assert.rejects(run(), /Archive verification failed/);
  assert.deepEqual(await snapshot(),before);
  await db.exec("drop trigger fail on market_archive.batches");
  assert.deepEqual(await run(),[{result:{archived:2,legacy_caches:1}}]);
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(await query("select ticker from current_stock_ratings where valuation_projection is not null"),[{ticker:'STALE'}]);
  assert.deepEqual(await run(),[{result:{archived:0,legacy_caches:0}}]);
  await db.exec("insert into price_history(ticker,date,close) values ('OLD','2000-01-01',99)");
  await run();
  assert.deepEqual(await query("select close from complete_price_history where date='2000-01-01' and ticker='OLD'"),[{close:99}]);
  await db.exec("set role service_role");
  await snapshot();
  await assert.rejects(run(),/permission denied/);
});
