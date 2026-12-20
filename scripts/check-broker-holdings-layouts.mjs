import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(readFileSync(join(root, "lib/holdingsImport/brokerLayouts.json"), "utf8"));

function normalize(text) {
  return text.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").toLowerCase();
}

async function fetchPage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; IntrisalHoldingsLayoutCheck/1.0)",
        accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
    });
    if (!response.ok) return null;
    const text = await response.text();
  if (text.length < 200) return null;
  if (/attention required|cf-browser-verification/i.test(text)) return null;
  return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const results = [];
for (const broker of catalog.brokers) {
  if (!broker.sources.length || !broker.phrases.length) {
    results.push({ id: broker.id, status: "ok", missing: [] });
    continue;
  }
  const pages = [];
  for (const source of broker.sources) pages.push(await fetchPage(source));
  const readable = pages.filter(Boolean);
  if (!readable.length) {
    results.push({ id: broker.id, status: "unverified", missing: [], source: broker.sources[0] });
    continue;
  }
  const haystack = normalize(readable.join("\n"));
  const missing = broker.phrases.filter(phrase => !haystack.includes(phrase.toLowerCase()));
  const blocked = missing.length === broker.phrases.length;
  results.push({
    id: broker.id,
    status: blocked ? "unverified" : missing.length ? "changed" : "ok",
    missing: blocked ? [] : missing,
    source: broker.sources[0],
  });
}

const changed = results.filter(result => result.status === "changed");
const unverified = results.filter(result => result.status === "unverified");
console.log(JSON.stringify({
  catalogChecked: catalog.checked,
  checked: results.length,
  changed: changed.length,
  unverified: unverified.length,
  results,
}, null, 2));

if (changed.length) process.exitCode = 1;
