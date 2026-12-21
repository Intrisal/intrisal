import catalog from "./brokerLayouts.json";

export type BrokerLayout = {
  id: string;
  name: string;
  themes: string[];
  surfaces: string[];
  quantity: string[];
  averageCost: string[];
  totalCost: string[];
  notes: string;
  sources: string[];
  phrases: string[];
};

export type BrokerLayoutCatalog = {
  checked: string;
  brokers: BrokerLayout[];
};

export const BROKER_LAYOUT_CATALOG = catalog as BrokerLayoutCatalog;

export function brokerLayouts() {
  return BROKER_LAYOUT_CATALOG.brokers;
}

export function brokerLayoutCheckedOn() {
  return BROKER_LAYOUT_CATALOG.checked;
}

const SIGNATURES: { id: string; pattern: RegExp }[] = [
  { id: "wealthsimple", pattern: /\bwealthsimple\b|\bacc\.?\s*allocation\b|\ball-?time return\b/i },
  { id: "questrade", pattern: /\bquestrade\b|\bopen qty\b/i },
  { id: "td", pattern: /\bwebBroker\b|\btd direct investing\b|\baverage cost\/unit\b/i },
  { id: "rbc", pattern: /\brbc direct investing\b|\brbc di\b/i },
  { id: "bmo", pattern: /\bbmo investorline\b|\binvestorline\b/i },
  { id: "cibc", pattern: /\binvestor'?s edge\b|\bcibc\b/i },
  { id: "scotia", pattern: /\bitrade\b|\bscotia\b/i },
  { id: "nbdb", pattern: /\bnational bank direct brokerage\b|\bnbdb\b/i },
  { id: "desjardins", pattern: /\bdisnat\b|\bdesjardins\b/i },
  { id: "ibkr", pattern: /\binteractive brokers\b|\bibkr\b|\bclient portal\b|\bnet liquidation value\b|\bimpact lens\b/i },
  { id: "fidelity", pattern: /\bfidelity\b|\bcost basis per share\b/i },
  { id: "schwab", pattern: /\bschwab\b|\bcost\/share\b/i },
  { id: "robinhood", pattern: /\brobinhood\b/i },
  { id: "etrade", pattern: /\be\*?trade\b|\bprice paid\b/i },
  { id: "vanguard", pattern: /\bvanguard\b/i },
  { id: "webull", pattern: /\bwebull\b|\bmkt value\/qty\b|\blast\/avg\b/i },
  { id: "moomoo", pattern: /\bmoomoo\b|\bmv\/qty\b|\bprice\/cost\b/i },
  { id: "tastytrade", pattern: /\btastytrade\b|\btrd prc\b/i },
  { id: "merrill", pattern: /\bmerrill\b/i },
  { id: "public", pattern: /\bpublic\.com\b/i },
  { id: "sofi", pattern: /\bsofi\b/i },
  { id: "firstrade", pattern: /\bfirstrade\b/i },
  { id: "tradestation", pattern: /\btradestation\b/i },
  { id: "qtrade", pattern: /\bqtrade\b/i },
  { id: "cashapp", pattern: /\bcash app\b/i },
];

export function detectScreenshotBroker(text: string) {
  const hit = SIGNATURES.find(item => item.pattern.test(text));
  const layout = brokerLayouts().find(item => item.id === (hit?.id ?? "generic"));
  return {
    id: layout?.id ?? "generic",
    name: layout?.name ?? "Other brokerage",
    notes: layout?.notes ?? "",
  };
}

export function screenshotBrokerLabel(id: string | null | undefined) {
  if (!id) return "Other brokerage";
  return brokerLayouts().find(item => item.id === id)?.name ?? "Other brokerage";
}
