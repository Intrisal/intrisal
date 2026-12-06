import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { startFreeTrial } from "@/lib/billing";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  try {
    const status = await startFreeTrial(session.sub);
    return NextResponse.json(status);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start free trial.";
    const status = /already used/i.test(message) ? 409 : 500;
    console.error("Failed to start free trial:", error);
    return NextResponse.json({ error: message }, { status });
  }
}
