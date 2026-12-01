import { notFound } from "next/navigation";

export default async function StockViewPage({ params }: { params: Promise<{ view: string; ticker: string }> }) {
  const { view, ticker } = await params;
  if (!["graph", "fundamental", "valuation", "advanced"].includes(view)
    || !/^[a-z][a-z0-9]{0,7}(?:[.-][a-z0-9]{1,3})?$/i.test(ticker)) notFound();
  return null;
}
