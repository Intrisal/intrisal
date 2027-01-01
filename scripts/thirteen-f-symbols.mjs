// Node 24. Looks up display tickers for 13F holdings outside the tracked directory.
// Sends only public CUSIPs to OpenFIGI (no key: 25 requests a minute, 10 IDs each). Never contacts Supabase.
import { writeFile } from "node:fs/promises";
import bundled from "../lib/thirteenF/bundled.json" with { type: "json" };
import history from "../lib/thirteenF/history.json" with { type: "json" };
import comparisons from "../lib/thirteenF/comparisons.json" with { type: "json" };
import identifiers from "../lib/thirteenF/identifiers.json" with { type: "json" };
import reviewed from "../lib/thirteenF/reviewed.json" with { type: "json" };

const tracked = { ...identifiers.map, ...reviewed.map };
const types = new Set(["Common Stock", "ADR", "REIT", "MLP", "ETP", "NY Reg Shrs", "Tracking Stk", "Ltd Part"]);
const ids = [...new Set([
  ...bundled.flatMap(s => s.positions.map(([id]) => id)),
  ...Object.values({ ...comparisons, ...history }).flatMap(reports => reports.flatMap(r => r.positions.map(p => p.code))),
])].filter(id => !tracked[id]).sort();

const map = {};
for (let i = 0; i < ids.length; i += 10) {
  const batch = ids.slice(i, i + 10);
  const request = () => fetch("https://api.openfigi.com/v3/mapping", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(30_000),
    // CUSIPs that start with a letter are CINS numbers (non-US issuers).
    body: JSON.stringify(batch.map(id => ({ idType: /^[A-Z]/.test(id) ? "ID_CINS" : "ID_CUSIP", idValue: id, exchCode: "US" }))),
  });
  let response = await request();
  for (let retry = 0; response.status === 429 && retry < 5; retry++) {
    await new Promise(done => setTimeout(done, 20_000));
    response = await request();
  }
  if (!response.ok) throw new Error(`OpenFIGI HTTP ${response.status}`);
  (await response.json()).forEach((result, n) => {
    const match = result.data?.find(item => types.has(item.securityType));
    const symbol = match?.ticker?.replace("/", ".");
    if (symbol && /^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(symbol)) map[batch[n]] = symbol;
  });
  if (i % 200 === 0) console.log(`${i}/${ids.length}`);
  await new Promise(done => setTimeout(done, 2_500));
}
if (Object.keys(map).length < ids.length / 3) throw new Error("Too few matches; keeping the old file");
await writeFile(new URL("../lib/thirteenF/symbols.json", import.meta.url),
  JSON.stringify({ source: "https://www.openfigi.com/api", map }, null, 2) + "\n");
console.log(`${Object.keys(map).length} of ${ids.length} resolved`);
