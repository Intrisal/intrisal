import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

// All requests target loopback and use synthetic accounts and a disposable key.
const authKey = randomBytes(32).toString("hex");
const cronKey = randomBytes(32).toString("hex");
const accounts = {
  paid: "11111111-1111-4111-8111-111111111111",
  unpaid: "22222222-2222-4222-8222-222222222222",
};
const ticker = "Q" + randomBytes(3).toString("hex").toUpperCase();
let retries = 0;
let priceCalls = 0;
let version = 1;
const fixture = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  let data;
  if (url.pathname === "/rest/v1/app_users") {
    const id = url.searchParams.get("id")?.replace("eq.", "");
    data = [{ session_version: version, billing_exempt: id === accounts.paid, subscription_status: null }];
  } else if (url.pathname.endsWith("/audit_consume_request_budget")) {
    data = retries;
  } else if (url.pathname.endsWith("/audit_simulation_prices")) {
    priceCalls++;
    data = [{ ticker, dates: ["2026-12-14"], closes: [100] }];
  } else if (url.pathname.endsWith("/audit_workflow_health")) {
    data = { jobs: {}, ratings: { pending: 0 }, edgar: { pending: 0 } };
  } else {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(data));
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");

function session(user) {
  const body = Buffer.from(JSON.stringify({
    sub: accounts[user], email: user + "@example.invalid", name: user, version: 1,
    exp: Math.floor(Date.now() / 1000) + 600,
  })).toString("base64url");
  const mac = createHmac("sha256", authKey).update(body).digest("base64url");
  return { Cookie: "intrisal_session=" + body + "." + mac };
}

const portProbe = createServer();
portProbe.listen(0, "127.0.0.1");
await once(portProbe, "listening");
const { port } = portProbe.address();
await new Promise(resolve => portProbe.close(resolve));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  windowsHide: true,
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    ...process.env, AUTH_SECRET: authKey, CRON_SECRET: cronKey, PRODUCT_RATE_LIMIT_MODE: "enforce",
    SUPABASE_URL: "http://127.0.0.1:" + fixture.address().port,
    SUPABASE_SERVICE_ROLE_KEY: randomBytes(12).toString("hex"),
  },
});
const origin = "http://127.0.0.1:" + port;
const get = (path, headers) => fetch(origin + path, { headers, redirect: "manual", signal: AbortSignal.timeout(5000) });
const route = "/api/market/simulation-history?symbols=" + ticker;
try {
  for (let i = 0; i < 50; i++) {
    if (await get("/login").then(response => response.ok).catch(() => false)) break;
    if (i === 49 || server.exitCode !== null) throw new Error("Local production server did not start");
    await delay(150);
  }
  assert.equal((await get(route)).status, 401);
  assert.equal((await get(route, session("unpaid"))).status, 403);
  const good = await get(route, session("paid"));
  assert.equal(good.status, 200);
  assert.equal((await good.json())[ticker].closes[0], 100);
  assert.equal(priceCalls, 1);

  retries = 12;
  const limited = await get(route, session("paid"));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "12");
  assert.equal(priceCalls, 1);

  retries = 0;
  version = 2;
  assert.equal((await get(route, session("paid"))).status, 401);
  assert.deepEqual(await (await get("/api/auth/me", session("paid"))).json(), { user: null });

  const crossOrigin = await fetch(origin + "/api/watchlist", {
    method: "PUT", headers: { ...session("paid"), Origin: "https://other.example.invalid" },
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal((await get("/api/cron/health")).status, 401);
  assert.equal((await get("/api/cron/health", { Authorization: "Bearer " + cronKey })).status, 200);
  console.log("Verified sign-in, entitlement, 429, session revocation, cross-origin guards and cron health in the production build.");
} finally {
  server.kill();
  fixture.close();
}
