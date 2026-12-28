// Federal Reserve Board H.10 rates, read from the Board's own release pages.
// The Board places its website information in the public domain and asks to be
// cited: https://www.federalreserve.gov/disclaimer.htm
// FRED republishes these rates under terms that restrict storage and commercial use.
/** Page code, and whether the rate is quoted as USD per unit of foreign currency.
 * @type {Record<string, [string, boolean?]>} */
export const boardSeries = {
  AUD: ["al", true], BRL: ["bz"], CAD: ["ca"], CHF: ["sz"], CNY: ["ch"], DKK: ["dn"],
  EUR: ["eu", true], GBP: ["uk", true], INR: ["in"], JPY: ["ja"], KRW: ["ko"], MXN: ["mx"],
  NOK: ["no"], SEK: ["sd"], TWD: ["ta"],
};

const titles = {
  AUD: "Australian", BRL: "Brazilian", CAD: "Canadian", CHF: "Swiss", CNY: "Chinese", DKK: "Danish",
  EUR: "euro", GBP: "British Pound", INR: "Indian", JPY: "Japanese", KRW: "Korean", MXN: "Mexican",
  NOK: "Norwegian", SEK: "Swedish", TWD: "Taiwan",
};
const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** @param {string} currency */
export function boardHistoryUrl(currency) {
  return "https://www.federalreserve.gov/releases/h10/hist/dat00_" + boardSeries[currency][0] + ".htm";
}

/** Dates before 2000 are on separate pages, so every two-digit year here is 20xx.
 * @param {string} html @param {string} currency @returns {[string, number][]} */
export function parseBoardHistory(html, currency) {
  const title = html.match(/Historical Rates for the\s+([^"<]+)/i)?.[1] ?? "";
  if (!title.toLowerCase().includes(titles[currency].toLowerCase())) throw new Error("Unexpected H.10 page for " + currency);
  return [...html.matchAll(/<th\b[^>]*>\s*(\d{1,2})-([A-Z]{3})-(\d{2})\s*<\/th>\s*<td\b[^>]*>\s*([\d.]+|ND)\s*<\/td>/g)].flatMap(match => {
    const month = months.indexOf(match[2]) + 1;
    const amount = Number(match[4]);
    if (!month || !Number.isFinite(amount) || amount <= 0) return [];
    return [[`20${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`, amount]];
  });
}
