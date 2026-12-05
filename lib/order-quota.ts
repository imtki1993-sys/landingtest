/* Commandes restantes ce mois-ci pour un workspace (mêmes règles que app/api/external-orders). */

export async function remainingOrderQuota(s: any, workspaceId: string): Promise<number | null> {
  const { data: sub, error } = await s
    .from("workspace_subscriptions")
    .select("status,order_monthly_limit")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw error;
  if (sub && !["active", "trialing"].includes(String(sub.status))) return 0;
  const limit = Number(sub?.order_monthly_limit || 0);
  if (limit <= 0) return null;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { count, error: ce } = await s
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .gte("created_at", monthStart.toISOString());
  if (ce) throw ce;
  return Math.max(0, limit - (count || 0));
}
