import { AdminDataError, adminData } from "@/lib/adminData";
import type { SessionPayload } from "@/lib/authSession";

export type SessionAccount = {
  session_version: number;
  billing_exempt: boolean;
  subscription_status: string | null;
  trial_ends_at: string | null;
  bonus_access_until: string | null;
};

export async function readSessionAccount(session: SessionPayload): Promise<SessionAccount | null> {
  const version = session.version ?? 0;
  const filter = { id: "eq." + session.sub, limit: "1" };
  const fields = "billing_exempt,subscription_status,trial_ends_at,bonus_access_until";
  try {
    const [account] = await adminData<SessionAccount[]>("app_users", {
      query: { ...filter, select: "session_version," + fields },
    });
    return account?.session_version === version ? account : null;
  } catch (error) {
    if (!(error instanceof AdminDataError) || !error.missingSessionVersion) throw error;
    if (version !== 0) return null;
    const [account] = await adminData<Omit<SessionAccount, "session_version">[]>("app_users", {
      query: { ...filter, select: fields },
    });
    return account ? { ...account, session_version: 0 } : null;
  }
}
