import { NextResponse, after } from "next/server";
import { adminDb } from "../../../../../lib/server-auth";
import { reportError } from "../../../../../lib/monitoring";
import { isValidYouCanSignature } from "../../../../../lib/youcan/security";
import { getOrder, type YouCanConnectionRow } from "../../../../../lib/youcan/client";
import { importYouCanOrder } from "../../../../../lib/youcan/import-order";

const ORDER_TOPICS = ["order.created", "order.updated"];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const raw = await req.text();
    const secret = process.env.YOUCAN_CLIENT_SECRET;
    if (!secret || !isValidYouCanSignature(req.headers.get("x-youcan-signature"), raw, secret))
      return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "invalid_json" }, { status: 400 });
    }
    const { id } = await params;
    const s = adminDb();
    // tenant-ok: webhook signé, connexion lue par son id
    const { data, error } = await s.from("youcan_connections").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    const conn = data as YouCanConnectionRow | null;
    if (!conn || conn.status === "disconnected") return NextResponse.json({ error: "gone" }, { status: 410 });

    const storeId = body?.data?.store_id != null ? String(body.data.store_id) : "";
    if (storeId) {
      if (!conn.store_id) {
        // tenant-ok: webhook signé, connexion lue par son id
        const { error: upError } = await s
          .from("youcan_connections")
          .update({ store_id: storeId, updated_at: new Date().toISOString() })
          .eq("id", conn.id)
          .eq("workspace_id", conn.workspace_id);
        if (upError) throw upError;
        conn.store_id = storeId;
      } else if (conn.store_id !== storeId) {
        return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
      }
    }

    const topic = String(body?.event_name || req.headers.get("x-youcan-topic") || "");
    const orderId = body?.data?.id != null ? String(body.data.id) : "";
    if (ORDER_TOPICS.includes(topic) && orderId) {
      after(async () => {
        try {
          const order = await getOrder(s, conn, orderId);
          await importYouCanOrder(s, conn, order);
        } catch (e) {
          reportError(e, "api/youcan/webhook");
        }
      });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    reportError(e, "api/youcan/webhook");
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
