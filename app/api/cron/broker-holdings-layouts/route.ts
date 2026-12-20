import { NextResponse } from "next/server";
import { checkBrokerHoldingsLayouts } from "@/lib/brokerLayoutCheck";
import { monitoredCron } from "@/lib/monitoredCron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run() {
  const result = await checkBrokerHoldingsLayouts();
  return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
}

export const GET = monitoredCron("broker-holdings-layouts", run);
