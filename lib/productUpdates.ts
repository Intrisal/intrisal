/** Product announcement emails: one per account per announcement, with its own opt-out. */

import { createHmac, timingSafeEqual } from "node:crypto";
import { adminData } from "./adminData";
import { authSecretOrEmpty } from "./authSecret";
import { productUpdateEmail, sendEmail } from "./mail";
import { claimDelivery } from "./workflowDelivery";

/** Change for the next announcement, together with the content in productUpdateEmail. */
export const ANNOUNCEMENT_ID = "2026-12-new-features";

function signature(userId: string) {
  const secret = authSecretOrEmpty();
  if (!secret) throw new Error("AUTH_SECRET is required for unsubscribe links");
  return createHmac("sha256", secret).update("product-unsub:" + userId).digest("base64url");
}

export function createProductUnsubscribeToken(userId: string) {
  return userId + "." + signature(userId);
}

export function verifyProductUnsubscribeToken(token: string) {
  const [userId, given] = token.split(".");
  if (!userId || !given || !authSecretOrEmpty()) return null;
  const a = Buffer.from(given);
  const b = Buffer.from(signature(userId));
  return a.length === b.length && timingSafeEqual(a, b) ? userId : null;
}

export async function optOutOfProductEmails(userId: string) {
  await adminData("app_users", {
    method: "PATCH", query: { id: "eq." + userId },
    body: { product_email_opt_out: true }, prefer: "return=minimal",
  });
}

/** With send false, only counts who would receive it. */
export async function sendProductAnnouncement(origin: string, send: boolean) {
  // Fails before any email goes out if the opt-out column has not been migrated.
  const users = await adminData<{ id: string; email: string; name: string }[]>("app_users", {
    query: { select: "id,email,name", product_email_opt_out: "eq.false", order: "created_at.asc", limit: "1000" },
  });
  const result = { considered: users.length, sent: 0, skipped: 0, failed: 0 };
  if (!send) return result;
  for (const user of users) {
    try {
      const delivery = user.email ? await claimDelivery("announcement", ANNOUNCEMENT_ID + ":" + user.id) : null;
      if (delivery?.state !== "claimed") {
        result.skipped += 1;
        continue;
      }
      const unsubscribeUrl = `${origin}/api/product-updates/unsubscribe?token=${encodeURIComponent(createProductUnsubscribeToken(user.id))}`;
      await sendEmail({
        to: user.email,
        ...productUpdateEmail({ name: user.name || "there", origin, unsubscribeUrl }),
        headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
        idempotencyKey: "announcement-" + ANNOUNCEMENT_ID + "-" + user.id,
      });
      await delivery.complete();
      result.sent += 1;
      // Stay under the email provider's rate limit.
      await new Promise(resolve => setTimeout(resolve, 600));
    } catch {
      result.failed += 1;
      console.error("Product announcement email failed");
    }
  }
  return result;
}
