import { NextResponse } from "next/server";
import { adminData } from "@/lib/adminData";
import { authorizedCron } from "@/lib/cronAuth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  try {
    return NextResponse.json(await adminData("rpc/audit_workflow_health", { body: {} }), { headers });
  } catch {
    return NextResponse.json({ error: "Workflow health is unavailable" }, { status: 503, headers });
  }
}
