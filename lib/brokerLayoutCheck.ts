import { BROKER_LAYOUT_CATALOG, type BrokerLayout } from "@/lib/holdingsImport/brokerLayouts";

export type BrokerLayoutCheck = {
  id: string;
  name: string;
  status: "ok" | "changed" | "unverified";
  missing: string[];
  source: string | null;
};

function normalize(text: string) {
  return text.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").toLowerCase();
}

async function fetchPage(url: string) {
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

async function checkBroker(broker: BrokerLayout): Promise<BrokerLayoutCheck> {
  if (!broker.sources.length || !broker.phrases.length) {
    return { id: broker.id, name: broker.name, status: "ok", missing: [], source: null };
  }
  const pages = await Promise.all(broker.sources.map(fetchPage));
  const readable = pages.filter((page): page is string => Boolean(page));
  if (!readable.length) {
    return { id: broker.id, name: broker.name, status: "unverified", missing: [], source: broker.sources[0] ?? null };
  }
  const haystack = normalize(readable.join("\n"));
  const missing = broker.phrases.filter(phrase => !haystack.includes(phrase.toLowerCase()));
  const blocked = missing.length === broker.phrases.length;
  return {
    id: broker.id,
    name: broker.name,
    status: blocked ? "unverified" : missing.length ? "changed" : "ok",
    missing: blocked ? [] : missing,
    source: broker.sources[0] ?? null,
  };
}

/** Re-fetch public brokerage help pages and flag holdings language that no longer matches the catalog. */
export async function checkBrokerHoldingsLayouts() {
  const results = await Promise.all(BROKER_LAYOUT_CATALOG.brokers.map(checkBroker));
  const changed = results.filter(result => result.status === "changed");
  const unverified = results.filter(result => result.status === "unverified");
  return {
    checked: results.length,
    changed: changed.length,
    unverified: unverified.length,
    errors: changed.length,
    catalogChecked: BROKER_LAYOUT_CATALOG.checked,
    results,
  };
}
