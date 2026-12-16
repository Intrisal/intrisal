import { secFetch } from "@/lib/edgar";

const forms = ["8-K", "6-K", "10-K", "10-Q", "20-F", "40-F"] as const;
type Form = (typeof forms)[number];

export function parseCurrentFilings(xml: string, cutoff: number) {
  if (!/<feed\b[^>]*xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/i.test(xml)) {
    throw new Error("Invalid SEC current filings feed");
  }
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].flatMap(([, entry]) => {
    const ref = entry.match(/\/Archives\/edgar\/data\/(\d+)\/\d{18}\/(\d{10}-\d{2}-\d{6})-index\.htm\b/i);
    const form = entry.match(/<category\b[^>]*\bterm="([^"]+)"/i)?.[1];
    const published = Date.parse(entry.match(/<updated>([^<]+)<\/updated>/i)?.[1] ?? "");
    if (!ref || !form || !Number.isFinite(published) || published < cutoff) return [];
    return [{ cik: Number(ref[1]), accession: ref[2], form, published }];
  });
}

async function readFeed(form: Form, cutoff: number) {
  const url = new URL("https://www.sec.gov/cgi-bin/browse-edgar");
  url.search = new URLSearchParams({ action: "getcurrent", type: form, count: "100", output: "atom" }).toString();
  return parseCurrentFilings(await (await secFetch(url.href)).text(), cutoff)
    .filter(filing => filing.form === form || filing.form === form + "/A");
}

export async function readCurrentSecFilings(now: number) {
  const cutoff = now - 72 * 3_600_000;
  const feeds = await Promise.allSettled(forms.map(form => readFeed(form, cutoff)));
  const filings = feeds.flatMap(feed => feed.status === "fulfilled" ? feed.value : []);
  filings.sort((a, b) => b.published - a.published);
  return { filings, failedFeeds: feeds.filter(feed => feed.status === "rejected").length };
}
