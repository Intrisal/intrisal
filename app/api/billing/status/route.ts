import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBillingStatusForUser } from "@/lib/billing";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  try {
    const status = await getBillingStatusForUser(session.sub);
    return NextResponse.json(status);
  } catch (error) {
    console.error("Failed to load billing status:", error);
    return NextResponse.json({ error: "Could not load billing status" }, { status: 500 });
  }
}
