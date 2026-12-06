// Compteurs des commandes, communs à la page Commandes et au Dashboard (mêmes chiffres partout).

/** Compteurs des commandes (toutes, pas seulement la page affichée). */
export async function orderKpis(
  supabase: any,
  workspaceId: string,
  agentId: string | null,
  dateFrom: string | null,
  dateTo: string | null,
) {
  // Supabase renvoie au plus 1000 lignes par requête : lecture par paquets pour compter TOUTES les commandes
  const PAGE = 1000;
  const all: any[] = [];
  for (let from = 0; from < 200_000; from += PAGE) {
    let kpiQuery = supabase
      .from("orders")
      .select("id,total,shipment_status,tracking_number,lead_id,created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (agentId) kpiQuery = kpiQuery.eq("assigned_to", agentId);
    if (dateFrom) kpiQuery = kpiQuery.gte("created_at", dateFrom + "T00:00:00");
    if (dateTo)
      kpiQuery = kpiQuery.lt("created_at", new Date(new Date(dateTo + "T00:00:00").getTime() + 86400000).toISOString());
    const { data, error: kpiError } = await kpiQuery;
    if (kpiError) throw kpiError;
    all.push(...(data || []));
    if ((data || []).length < PAGE) break;
  }
  const allLeadIds = [...new Set(all.map((o: any) => o.lead_id).filter(Boolean))] as string[];
  // Statuts des leads par paquets de 300, en parallèle (une seule requête géante devenait lente)
  const chunks: string[][] = [];
  for (let i = 0; i < allLeadIds.length; i += 300) chunks.push(allLeadIds.slice(i, i + 300));
  const parts = await Promise.all(
    chunks.map((ids) => supabase.from("leads").select("id,status").eq("workspace_id", workspaceId).in("id", ids)),
  );
  const leadStatus = new Map<string, string>();
  for (const r of parts as any[]) {
    if (r.error) throw r.error;
    for (const l of r.data || []) leadStatus.set(l.id, l.status);
  }
  return {
    total: all.length,
    new: all.filter((o) => leadStatus.get(o.lead_id) === "NEW").length,
    call: all.filter((o) => ["CONTACTED", "NO_ANSWER", "CALL_BACK"].includes(String(leadStatus.get(o.lead_id) || "")))
      .length,
    confirmed: all.filter((o) => leadStatus.get(o.lead_id) === "CONFIRMED").length,
    sent: all.filter((o) => !!o.tracking_number && ["PENDING", "PICKED_UP", "IN_TRANSIT"].includes(o.shipment_status))
      .length,
    out: all.filter((o) => o.shipment_status === "OUT_FOR_DELIVERY").length,
    delivered: all.filter((o) => o.shipment_status === "DELIVERED").length,
    returns: all.filter((o) => ["FAILED", "RETURNING", "RETURNED", "CANCELLED"].includes(o.shipment_status)).length,
    // chiffre d'affaires de toutes les commandes, et commandes parties chez le livreur (taux de livraison)
    revenue: all.reduce((sum, o) => sum + Number(o.total || 0), 0),
    shipped: all.filter(
      (o) =>
        !!o.tracking_number ||
        ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED", "RETURNING", "RETURNED"].includes(
          o.shipment_status,
        ),
    ).length,
    deliveredRevenue: all
      .filter((o) => o.shipment_status === "DELIVERED")
      .reduce((sum, o) => sum + Number(o.total || 0), 0),
  };
}
