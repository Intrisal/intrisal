import { createHmac, randomInt } from "node:crypto";
import { adminData } from "./adminData";
import { resolveAuthSecret } from "./authSecret";
import { sendEmail } from "./mail";
import { checkRateLimit } from "./authRateLimit";

export async function verifyAccountCode(id: string, version: number, email: string, purpose: string, input: unknown) {
  const rate = await checkRateLimit("account-code:" + id, 10, 15 * 60_000);
  if (!rate.ok) return "limited";
  const code = input || String(randomInt(100000, 1000000));
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return "invalid";
  const digest = createHmac("sha256", resolveAuthSecret())
    .update(JSON.stringify([id, version, email, purpose, code])).digest("hex");
  if (input) {
    const used = await adminData<{ user_id: string }[]>("account_codes", {
      method: purpose === "email change" ? "GET" : "DELETE", prefer: "return=representation",
      query: { user_id: "eq." + id, purpose: "eq." + purpose, digest: "eq." + digest,
        expires_at: "gt." + new Date().toISOString(), select: "user_id" },
    });
    return used.length === 1 ? "verified" : "invalid";
  }
  await adminData("account_codes", {
    prefer: "resolution=merge-duplicates,return=minimal",
    body: { user_id: id, purpose, digest, expires_at: new Date(Date.now() + 600000).toISOString() },
  });
  const text = `Your Intrisal code for ${purpose} is ${code}. It expires in 10 minutes. Never share this code.`;
  await sendEmail({ to: email, subject: "Intrisal verification code", text, html: `<p>${text}</p>` });
  return "sent";
}
