import { NextResponse } from "next/server";
import { publicMessage } from "../../../../lib/public-error";
import { reportError } from "../../../../lib/monitoring";
import { serviceDb } from "../../../../lib/ozon";
import {
  listOrders,
  refreshConnection,
  subscribe,
  unsubscribe,
  type YouCanConnectionRow,
} from "../../../../lib/youcan/client";
import { importYouCanOrder } from "../../../../lib/youcan/import-order";

export const maxDuration = 60;

const SCOPE = "api/cron/youcan-sync";
const BACKFILL_BATCH = 5;
const REFRESH_BATCH = 20;
const SAFETY_BATCH = 20;
const EVENTS = ["order.created", "order.updated"];
const HOOKS_ERROR = "Webhooks YouCan non enregistrés";
const REFRESH_WINDOW_MS = 2 * 24 * 3600 * 1000;
const TIME_BUDGET_MS = 45_000;
const LIST_ERROR = "Import YouCan interrompu, nouvel essai au prochain passage";

async function patchConnection(s: any, conn: YouCanConnectionRow, patch: Record<string, any>) {
  // tenant-ok: cron de la plateforme, tous les comptes
  const { error } = await s
    .from("youcan_connections")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", conn.id)
    .eq("workspace_id", conn.workspace_id);
  if (error) throw error;
}

// Importe une page de l'historique ; retourne les compteurs de la page.
async function backfillPage(s: any, conn: YouCanConnectionRow, deadline: number) {
  const counts = { imported: 0, skipped: 0 };
  const page = Math.max(1, Number(conn.backfill_page) || 1);
  let list: { orders: any[]; totalPages: number };
  try {
    list = await listOrders(s, conn, page);
  } catch (e: any) {
    // Reconnexion requise : le client a déjà marqué la connexion, rien à ajouter.
    if (e?.message === "youcan_reconnect_required") return counts;
    reportError(e, SCOPE);
    await patchConnection(s, conn, { last_error: LIST_ERROR });
    return counts;
  }

  const since = conn.backfill_since ? new Date(conn.backfill_since) : null;
  let reachedOlder = false;
  let timedOut = false;
  for (const order of list.orders) {
    if (Date.now() > deadline) {
      timedOut = true;
      break;
    }
    if (since && new Date(order.created_at) < since) {
      reachedOlder = true;
      continue;
    }
    try {
      const { result } = await importYouCanOrder(s, conn, order);
      if (result === "imported") counts.imported++;
      else if (result === "skipped") counts.skipped++;
    } catch (e) {
      reportError(e, SCOPE);
      counts.skipped++;
    }
  }

  // Budget épuisé : la page n'avance pas, le prochain passage la relit (les doublons sont ignorés).
  if (timedOut) {
    await patchConnection(s, conn, { last_synced_at: new Date().toISOString() });
    return counts;
  }

  const finished = reachedOlder || page >= list.totalPages;
  await patchConnection(s, conn, {
    last_synced_at: new Date().toISOString(),
    // Sans webhooks, l'erreur « Webhooks YouCan non enregistrés » doit rester visible.
    ...(conn.hook_ids?.length ? { last_error: null } : {}),
    ...(finished ? { status: "connected" } : { backfill_page: page + 1 }),
  });
  return counts;
}

// Réessaie l'abonnement aux webhooks ; en cas d'échec, retire les abonnements partiels et garde l'erreur.
async function ensureHooks(s: any, conn: YouCanConnectionRow) {
  const hookIds: string[] = [];
  try {
    for (const event of EVENTS) hookIds.push(await subscribe(s, conn, event));
  } catch (e: any) {
    for (const id of hookIds) await unsubscribe(s, conn, id).catch(() => {});
    if (e?.message !== "youcan_reconnect_required") reportError(e, SCOPE);
    await patchConnection(s, conn, { last_error: HOOKS_ERROR });
    return;
  }
  await patchConnection(s, conn, { hook_ids: hookIds, last_error: null });
  conn.hook_ids = hookIds;
}

// Relit la page 1 (commandes les plus récentes) : rattrape les webhooks perdus, les doublons sont ignorés.
async function importLatest(s: any, conn: YouCanConnectionRow, deadline: number) {
  const counts = { imported: 0, skipped: 0 };
  let orders: any[];
  try {
    orders = (await listOrders(s, conn, 1)).orders;
  } catch (e: any) {
    if (e?.message !== "youcan_reconnect_required") reportError(e, SCOPE);
    return counts;
  }
  for (const order of orders) {
    if (Date.now() > deadline) break;
    try {
      const { result } = await importYouCanOrder(s, conn, order);
      if (result === "imported") counts.imported++;
      else if (result === "skipped") counts.skipped++;
    } catch (e) {
      reportError(e, SCOPE);
      counts.skipped++;
    }
  }
  return counts;
}

export async function GET(req: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret) return NextResponse.json({ error: "CRON_SECRET manquant" }, { status: 503 });
    if (req.headers.get("authorization") !== "Bearer " + secret)
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    const deadline = Date.now() + TIME_BUDGET_MS;
    const s = serviceDb();

    // 1. Renouvellement des jetons proches de l'expiration (en premier : jamais affamé par les imports).
    // tenant-ok: cron de la plateforme, tous les comptes
    const { data: expiring, error: ee } = await s
      .from("youcan_connections")
      .select("*")
      .eq("status", "connected")
      // lt exclut déjà les jetons sans date (NULL)
      .lt("token_expires_at", new Date(Date.now() + REFRESH_WINDOW_MS).toISOString())
      .limit(REFRESH_BATCH);
    if (ee) throw ee;
    for (const conn of (expiring || []) as YouCanConnectionRow[]) {
      try {
        await refreshConnection(s, conn);
      } catch (e: any) {
        if (e?.message !== "youcan_reconnect_required") reportError(e, SCOPE);
      }
    }

    // 2. Import des 30 derniers jours, page par page, une connexion à la fois.
    // tenant-ok: cron de la plateforme, tous les comptes
    const { data: importing, error: ie } = await s
      .from("youcan_connections")
      .select("*")
      .eq("status", "importing")
      .order("updated_at", { ascending: true })
      .limit(BACKFILL_BATCH);
    if (ie) throw ie;
    let imported = 0,
      skipped = 0,
      connections = 0;
    const backfilled = new Set<string>();
    for (const conn of (importing || []) as YouCanConnectionRow[]) {
      if (Date.now() > deadline) break;
      connections++;
      backfilled.add(conn.id);
      try {
        const c = await backfillPage(s, conn, deadline);
        imported += c.imported;
        skipped += c.skipped;
      } catch (e) {
        reportError(e, SCOPE);
      }
    }

    // 3. Filet de sécurité : webhooks manquants et dernières commandes des boutiques connectées.
    // tenant-ok: cron de la plateforme, tous les comptes
    const { data: active, error: ae } = await s
      .from("youcan_connections")
      .select("*")
      .in("status", ["connected", "importing"])
      .order("updated_at", { ascending: true })
      .limit(SAFETY_BATCH);
    if (ae) throw ae;
    for (const conn of (active || []) as YouCanConnectionRow[]) {
      if (Date.now() > deadline) break;
      try {
        if (!conn.hook_ids?.length) await ensureHooks(s, conn);
        if (conn.status !== "connected" || backfilled.has(conn.id)) continue;
        const c = await importLatest(s, conn, deadline);
        imported += c.imported;
        skipped += c.skipped;
      } catch (e) {
        reportError(e, SCOPE);
      }
    }

    return NextResponse.json({ ok: true, imported, skipped, connections });
  } catch (e: any) {
    reportError(e, SCOPE);
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
