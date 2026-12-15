import { NextResponse } from "next/server";
import { bumpSessionVersion, getSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getSession().catch(() => null);
  if (session?.sub) {
    await bumpSessionVersion(session.sub).catch((error) => {
      console.error("Failed to revoke session on logout", error);
    });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(0), maxAge: 0 });
  return response;
}
