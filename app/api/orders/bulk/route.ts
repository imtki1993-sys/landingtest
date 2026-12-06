import { publicMessage } from "../../../../lib/public-error";
import { reportError } from "../../../../lib/monitoring";
import { NextResponse } from "next/server";
import { authContext } from "../../../../lib/server-auth";
export async function POST(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req),
      b = await req.json(),
      ids = Array.isArray(b.ids) ? b.ids.filter((x: any) => typeof x === "string").slice(0, 100) : [];
    if (!ids.length) return NextResponse.json({ error: "Aucune commande sélectionnée" }, { status: 400 });
    if (b.action === "CONFIRM") {
      const { data: orders } = await s
        .from("orders")
        .select("id,lead_id")
        .eq("workspace_id", workspaceId)
        .in("id", ids);
      const leadIds = (orders || []).map((x: any) => x.lead_id).filter(Boolean);
      if (leadIds.length) {
        const now = new Date().toISOString();
        const { error } = await s
          .from("leads")
          .update({ status: "CONFIRMED", confirmed_at: now })
          .eq("workspace_id", workspaceId)
          .in("id", leadIds);
        if (error) throw error;
        const rows = (orders || []).map((o: any) => ({
          workspace_id: workspaceId,
          order_id: o.id,
          source: "CRM",
          status: "LEAD_CONFIRMED",
          note: "Commande confirmée en action groupée",
        }));
        // tenant-ok: chaque ligne porte workspace_id
        if (rows.length) await s.from("order_status_history").insert(rows);
      }
      return NextResponse.json({ ok: true, updated: leadIds.length });
    }
    return NextResponse.json({ error: "Action groupée inconnue" }, { status: 400 });
  } catch (e: any) {
    reportError(e, "api/orders/bulk");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
