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

function looksLikeWealthsimple(text: string) {
  if (/\bwealthsimple\b|\bacc\.?\s*allocation\b/i.test(text)) return true;
  const allTime = /\ball[\s-]*t(?:ime|ae|rne|me)\b|\balltime\b/i.test(text);
  const damagedReturn = /\b(return|retum|rotum|retrn)\b/i.test(text);
  if (allTime && damagedReturn) return true;
  const todayReturn = /\btoday'?s?\s+(return|retum|rotum|retrn)\b/i.test(text);
  const totalValue = /\btotal\s+value\b/i.test(text);
  const accountCue = /\b(account|tfsa|rrsp|fhsa|non[-\s]?registered)\b/i.test(text);
  if (todayReturn && totalValue && accountCue) return true;
  const mobileList = /\bholdings\b/i.test(text) && /\b(stocks|etfs|crypto)\b/i.test(text);
  const labeledShares = /\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(text);
  const signedGain = /[+-]\s*\$\s*\d/.test(text);
  return mobileList && labeledShares && signedGain;
}

const SIGNATURES: { id: string; test: (text: string) => boolean }[] = [
  { id: "wealthsimple", test: looksLikeWealthsimple },
  { id: "questrade", test: text => /\bquestrade\b|\bopen qty\b/i.test(text) },
  { id: "td", test: text => /\bwebBroker\b|\btd direct investing\b|\baverage cost\/unit\b/i.test(text) },
  { id: "rbc", test: text => /\brbc direct investing\b|\brbc di\b/i.test(text) },
  { id: "bmo", test: text => /\bbmo investorline\b|\binvestorline\b/i.test(text) },
  { id: "cibc", test: text => /\binvestor'?s edge\b|\bcibc\b/i.test(text) },
  { id: "scotia", test: text => /\bitrade\b|\bscotia\b/i.test(text) },
  { id: "nbdb", test: text => /\bnational bank direct brokerage\b|\bnbdb\b/i.test(text) },
  { id: "desjardins", test: text => /\bdisnat\b|\bdesjardins\b/i.test(text) },
  { id: "ibkr", test: text => /\binteractive brokers\b|\bibkr\b|\bclient portal\b|\bnet liquidation value\b|\bimpact lens\b/i.test(text) },
  { id: "fidelity", test: text => /\bfidelity\b|\bcost basis per share\b/i.test(text) },
  { id: "schwab", test: text => /\bschwab\b|\bcost\/share\b/i.test(text) },
  { id: "robinhood", test: text => /\brobinhood\b/i.test(text) },
  { id: "etrade", test: text => /\be\*?trade\b|\bprice paid\b/i.test(text) },
  { id: "vanguard", test: text => /\bvanguard\b/i.test(text) },
  { id: "webull", test: text => /\bwebull\b|\bmkt value\/qty\b|\blast\/avg\b/i.test(text) },
  { id: "moomoo", test: text => /\bmoomoo\b|\bmv\/qty\b|\bprice\/cost\b/i.test(text) },
  { id: "tastytrade", test: text => /\btastytrade\b|\btrd prc\b/i.test(text) },
  { id: "merrill", test: text => /\bmerrill\b/i.test(text) },
  { id: "public", test: text => /\bpublic\.com\b/i.test(text) },
  { id: "sofi", test: text => /\bsofi\b/i.test(text) },
  { id: "firstrade", test: text => /\bfirstrade\b/i.test(text) },
  { id: "tradestation", test: text => /\btradestation\b/i.test(text) },
  { id: "qtrade", test: text => /\bqtrade\b/i.test(text) },
  { id: "cashapp", test: text => /\bcash app\b/i.test(text) },
];

export function detectScreenshotBroker(text: string) {
  const hit = SIGNATURES.find(item => item.test(text));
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
