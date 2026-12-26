import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBillingStatusForUser, updateUserBillingFields } from "@/lib/billing";
import { readBoundedJson } from "@/lib/requestGuards";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  try {
    const body = (await readBoundedJson(request, 1024).catch(() => ({}))) as { digestEmailOptIn?: unknown };
    if (typeof body.digestEmailOptIn !== "boolean") {
      return NextResponse.json({ error: "digestEmailOptIn must be a boolean" }, { status: 400 });
    }
    await updateUserBillingFields(session.sub, {
      digest_email_opt_in: body.digestEmailOptIn,
    });
    const status = await getBillingStatusForUser(session.sub);
    return NextResponse.json(status);
  } catch (error) {
    console.error("Digest preferences update failed:", error);
    return NextResponse.json({ error: "Could not update digest preferences" }, { status: 500 });
  }
}
