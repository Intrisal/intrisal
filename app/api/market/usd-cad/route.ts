import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const day = new URL(request.url).searchParams.get("date");
  let query = "recent=1";
  if (day !== null) {
    const time = Date.parse(day);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(time) || day < "2000-01-01" ||
        new Date(time).toISOString().slice(0, 10) !== day || time > Date.now()) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    }
    const { default: fx } = await import("@/data/fundamentals-fx.json");
    const index = (time - Date.parse(fx.start)) / 86400000;
    if (index < fx.history.CAD.length) {
      for (let offset = 0; offset <= 4; offset++) {
        const cadPerUsd = fx.history.CAD[index - offset];
        if (cadPerUsd && cadPerUsd > 0) return NextResponse.json({
          cadPerUsd, date: new Date(time - offset * 86400000).toISOString().slice(0, 10),
        });
      }
    }
    const from = new Date(time - 4 * 86400000).toISOString().slice(0, 10);
    query = `start_date=${from}&end_date=${day}`;
  }
  try {
    const response = await fetch("https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?" + query, {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error("Valet request failed");
    const { observations } = await response.json();
    const observation = observations?.at(-1);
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
