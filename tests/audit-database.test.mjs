import assert from "node:assert/strict";
import test from "node:test";
import { scratchDatabase } from "./scratch-database.mjs";

test("migrations rebuild and enforce audit guarantees in Postgres", async t => {
  const db = await scratchDatabase();
  t.after(() => db.close());
  const call = async (query, args = []) => (await db.query(query, args)).rows;
  await t.test("each stock retains its own five latest published changes", async () => {
    await call("insert into public.tickers(ticker) values ('HISTA'),('HISTB')");
    const publish = (ticker, day, signal) => call(
      "update public.current_stock_ratings set rating=$2::jsonb where ticker=$1",
      [ticker, JSON.stringify({ signal, priceAsOf: "2026-12-0" + day })]);
    for (const ticker of ["HISTA", "HISTB"]) await publish(ticker, 1, "Hold");
    await publish("HISTB", 2, "Sell");
    for (let day = 2; day <= 7; day++) await publish("HISTA", day, day % 2 ? "Hold" : "Buy");
    await publish("HISTA", 8, "Hold");
    const rows = await call("select changes from public.signal_history where ticker in ('HISTA','HISTB') order by ticker");
    assert.deepEqual(rows[0].changes.map(c => c.date), [7,6,5,4,3].map(day => "2026-12-0" + day));
    assert.deepEqual(rows[1].changes, [{ date: "2026-12-02", from: "Hold", to: "Sell" }]);
  });
  await t.test("Muse publishes complete snapshots and preserves active data on rejection", async () => {
    await call("insert into public.tickers(ticker,name) select 'MUSE'||i,'Muse test' from generate_series(1,500) i");
    const publish = async (id, date, kind, tags) => (await call(
      "select public.publish_muse_disruption($1,$2,'rubric-v1',$3,$4::jsonb) as result",
      [id, date, kind, JSON.stringify(tags)],
    ))[0].result;
    const baseline = Array.from({ length: 500 }, (_, i) => ({ ticker: "MUSE" + (i + 1), reason: "Original" }));
    const update = [{ ticker: "MUSE1", reason: "Updated" }];
    assert.equal(await publish("test-first", "2026-12-15", "full", baseline), "published");
    assert.equal(await publish("test-first", "2026-12-15", "full", baseline), "duplicate");
    assert.equal(await publish("test-partial", "2026-12-16", "full", update), "incomplete_snapshot");
    assert.equal(await publish("test-update", "2026-12-16", "interim", update), "published");
    assert.equal(await publish("test-old", "2026-12-15", "interim", update), "stale");
    assert.equal(await publish("test-update", "2026-12-16", "interim", baseline), "id_conflict");
    assert.equal((await call("select public.read_muse_disruption('MUSE1')->'tag'->>'reason' as reason"))[0].reason, "Updated");
    assert.equal((await call("select public.read_muse_disruption('MUSE2')->'tag'->>'reason' as reason"))[0].reason, "Original");
    assert.equal((await call("select count(*)::int as count from public.muse_disruption_snapshots"))[0].count, 2);
  });
  await t.test("disruption queue leases a pilot filing first and enforces the daily quota", async () => {
    await call(`insert into public.disruption_evidence_jobs(accession,cik,tickers,filed_on,form,priority)
      values ('0000000001-26-000001',1,array['OTHER'],current_date,'10-Q',false),
             ('0000000002-26-000001',2,array['ADBE'],current_date,'8-K',true)`);
    const claimed = await call("select accession, state, attempts from public.claim_disruption_evidence_job(gen_random_uuid(),1)");
    assert.deepEqual(claimed, [{ accession: "0000000002-26-000001", state: "running", attempts: 1 }]);
    assert.deepEqual(await call("select accession from public.claim_disruption_evidence_job(gen_random_uuid(),1)"), []);
    assert.equal((await call("select has_table_privilege('authenticated','public.disruption_evidence_jobs','SELECT') as readable"))[0].readable, false);
  });
  const [account] = await call("insert into public.app_users(name,email,password_hash) values ('Test','test@example.invalid','original') returning id");
  const id = account.id;
  const createTokens = (hashes) => call(
    "insert into public.password_reset_tokens(user_id,token_hash,expires_at) select $1, hash, now()+interval '1 hour' from unnest($2::text[]) as hash",
    [id, hashes],
  );
  const first = "1".repeat(64), second = "2".repeat(64), third = "3".repeat(64);
  await createTokens([first, second]);

  await t.test("one reset wins and consumes every outstanding token", async () => {
    const results = await Promise.all([
      call("select id, session_version from public.audit_reset_password($1,$2)", [first, "accepted"]),
      call("select id, session_version from public.audit_reset_password($1,$2)", [first, "duplicate"]),
      call("select id, session_version from public.audit_reset_password($1,$2)", [second, "other-link"]),
    ]);
    assert.equal(results.flat().length, 1);
    assert.equal(results.flat()[0].session_version, 1);
    assert.deepEqual(await call("select session_version, password_hash from public.app_users where id=$1", [id]),
      [{ session_version: 1, password_hash: "accepted" }]);
    assert.equal((await call("select count(*)::int as count from public.password_reset_tokens where used_at is not null"))[0].count, 2);
  });

  await t.test("failed password update rolls token consumption back", async () => {
    await createTokens([third]);
    await db.exec("alter table public.app_users add constraint test_password check(password_hash <> 'reject')");
    await assert.rejects(call("select id from public.audit_reset_password($1,$2)", [third, "reject"]));
    assert.deepEqual(await call("select used_at from public.password_reset_tokens where token_hash=$1", [third]), [{ used_at: null }]);
    assert.equal((await call("select session_version from public.app_users where id=$1", [id]))[0].session_version, 1);
    await call("update public.password_reset_tokens set expires_at=now()-interval '1 minute' where token_hash=$1", [third]);
    assert.deepEqual(await call("select id from public.audit_reset_password($1,$2)", [third, "expired"]), []);
  });

  await t.test("weighted quota and delivery leases", async () => {
    for (const allowed of [true, true, false]) {
      const retry = (await call("select public.audit_consume_request_budget('test-budget',5,2) as retry"))[0].retry;
      assert.equal(retry === 0, allowed);
      assert.ok(retry >= 0 && retry <= 60);
    }
    const lease = "12345678-1234-4234-9234-123456789012";
    const claim = async () => (await call("select public.audit_claim_delivery('stripe','evt_test',$1) as state", [lease]))[0].state;
    assert.equal(await claim(), "claimed");
    assert.equal(await claim(), "busy");
    await db.exec("update public.workflow_deliveries set lease_until=now()-interval '1 second'");
    assert.equal(await claim(), "claimed");
    await db.exec("update public.workflow_deliveries set completed_at=now()");
    assert.equal(await claim(), "completed");
  });

  await t.test("batch results preserve ordered adjusted closes and role grants", async () => {
    await db.exec("insert into public.tickers(ticker) values ('TEST'); insert into public.price_history(ticker,date,close,adjusted_close) values ('TEST','2026-12-01',123,119), ('TEST','2026-11-30',117,null)");
    const rows = await call("select ticker, dates::text[], closes::float8[] from public.audit_simulation_prices(array['TEST','TEST','MISSING'])");
    assert.deepEqual(rows, [{ ticker: "TEST", dates: ["2026-11-30", "2026-12-01"], closes: [117,119] }]);
    const grants = await call([
      "select has_function_privilege('anon','public.audit_reset_password(text,text)','EXECUTE') as reset_anon,",
      "has_function_privilege('authenticated','public.audit_simulation_prices(text[])','EXECUTE') as history_client,",
      "has_table_privilege('authenticated','public.signal_history','SELECT') as signal_client,",
      "has_table_privilege('anon','public.workflow_runs','SELECT') as job_client,",
      "has_function_privilege('service_role','public.audit_simulation_prices(text[])','EXECUTE') as history_server",
    ].join(" "));
    assert.deepEqual(grants, [{ reset_anon:false, history_client:false, signal_client:false, job_client:false, history_server:true }]);
  });

  await t.test("health overview reports job status and queue counts", async () => {
    await db.exec("insert into public.workflow_runs(job,status,finished_at) values ('prices','ok',now())");
    const [row] = await call("select public.audit_workflow_health() as health");
    assert.equal(row.health.jobs.prices.latest.status, "ok");
    assert.ok(row.health.jobs.prices.lastSuccessfulAt);
    assert.equal(row.health.jobs.edgar.latest, null);
    assert.equal(typeof row.health.ratings.pending, "number");
  });

  await t.test("unchanged valuation versions skip writes and stale workers cannot publish", async () => {
    await db.exec("insert into public.current_stock_ratings(ticker,revision) values ('TEST',4) on conflict (ticker) do update set revision=4");
    const publish = async revision => (await call("select public.audit_publish_stock_valuation('TEST',$1,'{}'::jsonb) as saved", [revision]))[0].saved;
    assert.equal(await publish(3), false);
    assert.equal(await publish(4), true);
    const before = await call("select xmin::text from public.stock_valuation_read_models");
    assert.equal(await publish(4), true);
    assert.deepEqual(await call("select xmin::text from public.stock_valuation_read_models"), before);
  });

  await t.test("market blocks revalidate historical corrections and keep raw and adjusted closes", async () => {
    const blocks = async known => (await call("select public.market_price_blocks('TEST',$1) as v", [JSON.stringify(known)]))[0].v;
    const original = await blocks({});
    assert.deepEqual(original.flatMap(b => b[2]), [["2026-12-01",123,119],["2026-11-30",117,null]]);
    const known = Object.fromEntries(original.map(([month,stamp]) => [month,stamp]));
    assert.deepEqual(await blocks(known), [["2026-12"],["2026-11"]]);
    await db.exec("update public.price_history set adjusted_close=115 where ticker='TEST' and date='2026-11-30'");
    const changed = await blocks(known);
    assert.deepEqual(changed[0], ["2026-12"]);
    assert.deepEqual(changed[1][2], [["2026-11-30",117,115]]);
    const [report] = await call(`select public.market_price_coverage()->'TEST' as coverage,
      public.market_quarter_dates('{"TEST":["2026-12-08","2026-11-30","2026-12-31"]}') as dates`);
    assert.equal(report.coverage.rows, 2);
    assert.deepEqual((await call(`select public.market_report_closes('{"TEST":"2026-12-31","NONE":"2026-12-31"}') as prices`))[0].prices, {TEST:123,NONE:null});
    assert.deepEqual(report.dates.TEST, ["2026-11-30","2026-12-01"]);
    assert.equal((await call("select has_function_privilege('anon','public.market_price_blocks(text,jsonb)','execute') as ok"))[0].ok,false);
  });

  await t.test("rating series preserve precision, nulls, chronology and revision guard", async () => {
    const model = { daily: { daily: [{date:"2026-11-30",point:null},{date:"2026-12-01",point:{ev_nopat:23.123456789}}] },
      adjustedPe: { daily: [{date:"2026-11-30",pe:19.56789},{date:"2026-12-01",pe:null}] } };
    const [{revision}] = await call("select revision from public.current_stock_ratings where ticker='TEST'");
    await call("select public.audit_publish_stock_valuation('TEST',$1,$2)",[revision,JSON.stringify(model)]);
    const [{series,stale}] = await call("select public.rating_valuation_series('TEST',$1) series, public.rating_valuation_series('TEST',$1::bigint-1) stale",[revision]);
    assert.equal(stale,null);
    assert.deepEqual(series, {ev:[["2026-11-30",null],["2026-12-01",23.123456789]],pe:[["2026-11-30",19.56789],["2026-12-01",null]]});
  });
});
