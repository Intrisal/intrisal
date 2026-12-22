import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { require } from "../scripts/market-runtime.mjs";

const store = require("../lib/stockStore.ts");
const { workflowUsage } = require("../lib/workflowUsage.ts");

test("price cache validates every read and drops missing months without rounding", async t => {
  const cwd = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), "intrisal-market-test-"));
  process.chdir(dir);
  t.after(async () => { process.chdir(cwd); await rm(dir, { recursive: true, force: true }); });
  const { readMarketBlocks } = require("../lib/marketReadCache.ts");
  const price = ["2026-12-02", 102.456789, null];
  const earlier = ["2026-11-30", 99, 96.123456789];
  const first = await readMarketBlocks("TEST", async known => {
    assert.deepEqual(known, {});
    return [["2026-12","a",[price]],["2026-11","b",[earlier]]];
  });
  const next = await readMarketBlocks("TEST", async known => {
    assert.deepEqual(known, {"2026-12":"a","2026-11":"b"});
    return [["2026-12"],["2026-11","c",[[earlier[0],99,98]]]];
  });
  assert.deepEqual(next[0], first[0]);
  assert.equal(first[1].adjusted_close, earlier[2]);
  assert.equal(next[1].adjusted_close, 98);
  assert.deepEqual(await readMarketBlocks("TEST", async () => [["2026-12"]]), [first[0]]);
  await assert.rejects(readMarketBlocks("TEST", async () => [["2026-11"]]), /Incomplete/);
});

test("valuation publication retries timeouts, serializes writes and respects revision rejection", async t => {
  process.env.SUPABASE_URL = "https://test.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only";
  let calls = 0, active = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.pathname, "/rest/v1/rpc/audit_publish_stock_valuation");
    assert.equal(options.headers.Prefer, "return=representation");
    assert.equal(++active, 1);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    calls++;
    if (calls === 1) return new Response("timeout", {status: 500});
    return Response.json(JSON.parse(options.body).p_revision === 2);
  });
  const usage = {dbRequests: 0, dbResponseBytes: 0, priceBytes: 0, valuationBytes: 0};
  const result = await workflowUsage.run(usage, () => Promise.all([
    store.saveStockValuationProjection("ONE",2,{}), store.saveStockValuationProjection("TWO",1,{}),
  ]));
  assert.deepEqual(result, [true,false]);
  assert.equal(calls,3);
  assert.equal(usage.dbRequests,3);
  assert.equal(usage.valuationBytes,16);
});
