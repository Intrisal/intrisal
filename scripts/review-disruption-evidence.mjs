// Run with node --env-file=.env.local scripts/review-disruption-evidence.mjs
const [action = "list", accession] = process.argv.slice(2);
if (!["list", "approve", "dismiss"].includes(action)
  || (action !== "list" && !/^\d{10}-\d{2}-\d{6}$/.test(accession ?? ""))) {
  throw new Error("Usage: review-disruption-evidence.mjs [list | approve ACCESSION | dismiss ACCESSION]");
}
const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) throw new Error("Configure Supabase server credentials first.");
const mutation = action !== "list";
const url = new URL("/rest/v1/disruption_evidence_jobs", base);
url.search = new URLSearchParams({
  select: "accession,filed_on,review_state,evidence",
  review_state: "eq.pending",
  state: "eq.complete",
  ...(mutation ? { accession: "eq." + accession } : { order: "filed_on.desc", limit: "50" }),
}).toString();
const response = await fetch(url, {
  method: mutation ? "PATCH" : "GET",
  headers: {
    apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
    ...(mutation ? { "Content-Type": "application/json", Prefer: "return=representation" } : {}),
  },
  body: mutation ? JSON.stringify({
    review_state: action === "approve" ? "approved" : "dismissed", reviewed_at: new Date().toISOString(),
  }) : undefined,
  redirect: "error",
  signal: AbortSignal.timeout(10_000),
});
if (!response.ok) throw new Error("Evidence review request failed (" + response.status + ")");
const rows = await response.json();
if (mutation && rows.length !== 1) throw new Error("No pending evidence matches that accession.");
console.log(JSON.stringify(rows, null, 2));
