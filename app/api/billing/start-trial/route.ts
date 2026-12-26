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
    const message = error instanceof Error ? error.message : "";
    if (/already used/i.test(message)) {
      return NextResponse.json({ error: "This account has already used its free trial." }, { status: 409 });
    }
    console.error("Failed to start free trial");
    return NextResponse.json({ error: "Could not start free trial." }, { status: 500 });
  }
}
