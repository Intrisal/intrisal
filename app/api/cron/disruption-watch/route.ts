import { NextResponse } from "next/server";
import { monitoredCron } from "@/lib/monitoredCron";
import { reviewDisruptionQueue, scanDisruptionFilings } from "@/lib/disruptionEvidence";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run() {
  const startedAt = Date.now();
  const scan = await scanDisruptionFilings(startedAt);
  const key = process.env.DISRUPTION_GEMINI_API_KEY;
  const reviews = key ? await reviewDisruptionQueue(key, startedAt + 53_000) : null;
  return NextResponse.json({
    ...scan,
    ...reviews,
    errors: scan.errors + (reviews?.errors ?? 0),
    paused: !key,
  });
}

export const GET = monitoredCron("disruption-watch", run);
