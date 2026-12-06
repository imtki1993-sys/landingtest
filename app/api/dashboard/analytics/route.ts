import { publicMessage } from "../../../../lib/public-error";
import { reportError } from "../../../../lib/monitoring";
import { NextResponse } from "next/server";
import { authContext } from "../../../../lib/server-auth";
import { orderKpis } from "../../../../lib/order-kpis";
import { AGENT_ROLE } from "../../../../lib/team";
export async function GET(req: Request) {
  const started = Date.now();
  try {
    const { s, workspaceId, role, user } = await authContext(req),
      epoch = "2000-01-01T00:00:00.000Z";
    // Commandes : mêmes compteurs que la page Commandes (table orders). Les statistiques de visites et le
    // classement des landings restent ceux de l'agrégat analytics.
    const [agg, k] = await Promise.all([
      s.rpc("analytics_dashboard_aggregate", {
        p_workspace_id: workspaceId,
        p_from: epoch,
        p_to: null,
        p_product_id: null,
      }),
      orderKpis(s, workspaceId, role === AGENT_ROLE ? user.id : null, null, null),
    ]);
    if (agg.error) throw agg.error;
    const a: any = agg.data || {},
      t: any = a.totals || {},
      orders = k.total,
      confirmed = k.confirmed,
      shipped = k.shipped,
      delivered = k.delivered,
      views = Number(t.views || 0);
    return NextResponse.json({
      totals: {
        orders,
        revenue: k.revenue,
        deliveredRevenue: k.deliveredRevenue,
        views,
        newLeads: k.new,
        confirmed,
        delivered,
        conversion: views ? (orders / views) * 100 : 0,
        confirmationRate: orders ? (confirmed / orders) * 100 : 0,
        deliveryRate: shipped ? (delivered / shipped) * 100 : 0,
      },
      topLandings: (Array.isArray(a.landings) ? a.landings : []).slice(0, 5),
      performance: { totalMs: Date.now() - started },
    });
  } catch (e: any) {
    reportError(e, "api/dashboard/analytics");
    return NextResponse.json({ error: publicMessage(e) }, { status: e.message === "Non autorisé" ? 401 : 500 });
  }
}
