import { revalidateTag, unstable_cache } from "next/cache";
import { refreshCompanyFilings } from "@/lib/companyData";
import { after, NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { readPreliminaryEarnings } from "@/lib/preliminaryEarnings";

export const maxDuration = 60;

const refreshFormal = unstable_cache(async (ticker: string, _accession: string) =>
  refreshCompanyFilings(ticker), ["preliminary-formal-reconciliation-v1"], { revalidate: 60 });

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  const query = new URL(request.url).searchParams;
  const currency = query.get("currency") ?? "USD";
  const storedPeriod = query.get("storedPeriod") ?? "";
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker) || !/^[A-Z]{3}$/.test(currency) || (storedPeriod && !/^\d{4}-\d{2}-\d{2}$/.test(storedPeriod))) {
    return NextResponse.json({ error: "Invalid ticker or currency" }, { status: 400 });
  }
  const { release, formalAccession } = await readPreliminaryEarnings(ticker, currency, storedPeriod);
  if (formalAccession) {
    after(async () => {
      try {
        const status = await refreshFormal(ticker, formalAccession);
        if (status === "updated" || status === "projected") {
          revalidateTag("fundamental-projection:" + ticker, { expire: 0 });
          revalidateTag("fundamental-ratios", { expire: 0 });
        }
      } catch (error) {
        console.error("Formal earnings reconciliation failed for " + ticker, error);
      }
    });
  }
  return NextResponse.json(release);
}
