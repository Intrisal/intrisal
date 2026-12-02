import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const envText = await readFile(resolve(root, ".env.local"), "utf8");
for (const line of envText.split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!match || process.env[match[1]]) continue;
  process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
}
const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local");

async function get(url) {
  const response = await fetch(url, {
    headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${key}` }) },
  });
  if (!response.ok) throw new Error(`Supabase returned ${response.status}`);
  return response.json();
}

const rows = [];
for (let offset = 0; ; offset += 500) {
  const page = await get(`${base}/rest/v1/tickers?select=ticker,company_description_form,company_description_as_of&order=ticker.asc&limit=500&offset=${offset}`);
  rows.push(...page);
  if (page.length < 500) break;
}
const profiles = Object.fromEntries(rows.filter((row) => row.company_description_form).map((row) => [row.ticker, {
  form: row.company_description_form,
  as_of: row.company_description_as_of,
} ]));
const directory = resolve(root, "scripts/db_state_data");
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, "company_descriptions_coverage.json"), JSON.stringify(profiles, null, 2) + "\n");

function parseCsv(source) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted && ch === '"' && source[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      row.push(cell); cell = "";
      if (row.some((part) => part !== "")) rows.push(row);
      row = [];
      if (ch === "\r" && source[i + 1] === "\n") i++;
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function csvCell(value) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }

const csvPath = resolve(root, "DB_TICKERS.csv");
const csvRows = parseCsv(await readFile(csvPath, "utf8"));
const headers = csvRows[0];
const tickerIndex = headers.indexOf("Ticker");
const descriptionIndex = headers.indexOf("Company description");
const filingIndex = headers.indexOf("Filings");
if (descriptionIndex < 0) headers.splice(filingIndex + 1, 0, "Company description");
const finalHeaders = csvRows[0];
for (const row of csvRows.slice(1)) {
  const ticker = row[tickerIndex];
  const status = profiles[ticker] ? `${profiles[ticker].form}${profiles[ticker].as_of ? ` · ${profiles[ticker].as_of}` : ""}` : "—";
  const idx = finalHeaders.indexOf("Company description");
  if (row.length < finalHeaders.length) row.splice(idx, 0, status);
  else row[idx] = status;
}
await writeFile(csvPath, csvRows.map((row) => row.map(csvCell).join(",")).join("\n") + "\n");

const mdPath = resolve(root, "DB_TICKERS.md");
let md = await readFile(mdPath, "utf8");
const lines = md.split(/\r?\n/);
const headLine = lines.findIndex((line) => line.startsWith("| Ticker |"));
if (headLine >= 0) {
  const columns = lines[headLine].split("|").slice(1, -1).map((value) => value.trim());
  let idx = columns.indexOf("Company description");
  if (idx < 0) {
    idx = columns.indexOf("Filings") + 1;
    columns.splice(idx, 0, "Company description");
    lines[headLine] = "| " + columns.join(" | ") + " |";
    const separator = lines[headLine + 1].split("|").slice(1, -1).map((value) => value.trim());
    separator.splice(idx, 0, "---");
    lines[headLine + 1] = "| " + separator.join(" | ") + " |";
  }
  for (let i = headLine + 2; i < lines.length && lines[i].startsWith("|"); i++) {
    const cells = lines[i].split("|").slice(1, -1).map((value) => value.trim());
    const ticker = cells[columns.indexOf("Ticker")];
    const profile = profiles[ticker];
    const value = profile ? `${profile.form}${profile.as_of ? ` · ${profile.as_of}` : ""}` : "—";
    if (cells.length < columns.length) cells.splice(idx, 0, value);
    else cells[idx] = value;
    lines[i] = "| " + cells.join(" | ") + " |";
  }
  md = lines.join("\n");
}
await writeFile(mdPath, md);

const now = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short",
}).format(new Date());
let state = (await readFile(resolve(root, "DB_STATE.md"), "utf8")).replace(/\r\n/g, "\n");
state = state.replace(/> Generated: \*\*[^*]+\*\*/, `> Generated: **${now}**`);
const formCounts = new Map();
for (const profile of Object.values(profiles)) formCounts.set(profile.form, (formCounts.get(profile.form) ?? 0) + 1);
const forms = [...formCounts].sort(([a], [b]) => a.localeCompare(b)).map(([form, count]) => `${form} ${count}`).join(", ") || "none";
const section = `## Company descriptions\n\n- **${Object.keys(profiles).length} of ${rows.length} tickers** have a saved description from SEC filings or issuer classification. Form/source counts: ${forms}. Source URLs and filing dates are stored once per ticker in Supabase; unmatched tickers remain blank and display “Company description unavailable.”\n\n`;
if (state.includes("## Company descriptions\n")) {
  state = state.replace(/## Company descriptions\n[\s\S]*?(?=\n## )/, section.trimEnd() + "\n");
} else {
  state = state.replace("## Per-ticker coverage", `${section}## Per-ticker coverage`);
}
state = state.replace("adjusted EPS, and exactly what is missing per ticker)", "adjusted EPS, KPI coverage, company-description source, and exactly what is missing per ticker)");
await writeFile(resolve(root, "DB_STATE.md"), state);
console.log(JSON.stringify({ tickers: rows.length, described: Object.keys(profiles).length, forms: Object.fromEntries(formCounts) }, null, 2));
