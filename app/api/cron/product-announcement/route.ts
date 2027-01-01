// Run by hand, not scheduled. Without ?send=1 it only reports the recipient count.
import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/googleOAuth";
import { mailConfigured } from "@/lib/mail";
import { monitoredCron } from "@/lib/monitoredCron";
import { sendProductAnnouncement } from "@/lib/productUpdates";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(request: Request) {
  const send = new URL(request.url).searchParams.get("send") === "1";
  if (send && !mailConfigured()) {
    return NextResponse.json({ error: "Email is not configured" }, { status: 503 });
  }
  try {
    return NextResponse.json(await sendProductAnnouncement(appOrigin() || "https://www.intrisal.com", send));
  } catch {
    console.error("Product announcement failed");
    return NextResponse.json({ error: "Product announcement failed" }, { status: 502 });
  }
}

export const GET = monitoredCron("product-announcement", run);
