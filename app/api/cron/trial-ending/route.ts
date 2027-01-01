import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/googleOAuth";
import { mailConfigured } from "@/lib/mail";
import { monitoredCron } from "@/lib/monitoredCron";
import { sendTrialReminders } from "@/lib/trialReminder";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run() {
  if (!mailConfigured()) {
    return NextResponse.json({ considered: 0, sent: 0, skipped: 0, failed: 0, error: "Email is not configured" });
  }
  try {
    return NextResponse.json(await sendTrialReminders(appOrigin() || "https://www.intrisal.com"));
  } catch {
    console.error("Trial reminder cron failed");
    return NextResponse.json({ error: "Trial reminder cron failed" }, { status: 502 });
  }
}

export const GET = monitoredCron("trial-ending", run);
