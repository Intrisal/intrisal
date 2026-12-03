import { NextResponse } from "next/server";

export async function GET() {
  try {
    const response = await fetch("https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1", {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error("Valet request failed");
    const { observations } = await response.json();
    const observation = observations?.[0];
    const cadPerUsd = Number(observation?.FXUSDCAD?.v);
    const date = observation?.d;
    if (!Number.isFinite(cadPerUsd) || cadPerUsd <= 0 || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error("Invalid Valet observation");
    }
    return NextResponse.json({ cadPerUsd, date });
  } catch {
    return NextResponse.json({ error: "USD/CAD exchange rate unavailable" }, { status: 502 });
  }
}
