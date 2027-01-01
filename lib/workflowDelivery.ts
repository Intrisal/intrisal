import { adminData } from "@/lib/adminData";

export async function claimDelivery(workflow: "stripe" | "watchlist-digest" | "trial-ending" | "announcement", eventKey: string) {
  const leaseId = crypto.randomUUID();
  const state = await adminData<"claimed" | "completed" | "busy">("rpc/audit_claim_delivery", {
    body: { p_workflow: workflow, p_key: eventKey, p_lease: leaseId },
  });
  const query = { workflow: "eq." + workflow, event_key: "eq." + eventKey, lease_id: "eq." + leaseId };
  return {
    state,
    complete: () => adminData("workflow_deliveries", {
      method: "PATCH", query, body: { completed_at: new Date().toISOString() }, prefer: "return=minimal",
    }),
    release: () => adminData("workflow_deliveries", {
      method: "PATCH", query, body: { lease_until: new Date().toISOString() }, prefer: "return=minimal",
    }),
  };
}
