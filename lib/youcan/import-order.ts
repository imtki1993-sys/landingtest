/* Importe une commande YouCan dans Commandes (lead + une commande par ligne). Appelé par le webhook et le cron. */
import { afterPublicOrder } from "../team";
import { reportError } from "../monitoring";
import { remainingOrderQuota } from "../order-quota";
import { mapYouCanOrder, type MappedLine, type MappedOrder } from "./map-order";
import type { YouCanConnectionRow } from "./client";

export type ImportResult = { result: "imported" | "duplicate" | "skipped" | "cancelled"; orderIds: string[] };

const DUPLICATE: ImportResult = { result: "duplicate", orderIds: [] };
const SKIPPED: ImportResult = { result: "skipped", orderIds: [] };

function slugify(v: string) {
  return (
    v
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70) || "produit"
  );
}

// Suffixe court pour éviter les collisions de slug entre deux imports simultanés.
function slugSuffix() {
  const rand = Array.from(
    { length: 4 },
    () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)],
  ).join("");
  return Date.now().toString().slice(-5) + "-" + rand;
}

// Date de la commande YouCan (ISO) ; maintenant si absente ou invalide.
function orderDate(v: string | null | undefined) {
  const t = v ? Date.parse(v) : NaN;
  return new Date(Number.isFinite(t) ? t : Date.now()).toISOString();
}

function monthStartUtc() {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

const lineTotal = (l: MappedLine) => Math.max(0, l.unitPrice * l.quantity + l.shippingPrice - l.discount);

async function bump(s: any, conn: YouCanConnectionRow, field: "imported_count" | "skipped_count") {
  const value = (conn[field] || 0) + 1;
  const { error } = await s
    .from("youcan_connections")
    .update({ [field]: value, updated_at: new Date().toISOString() })
    .eq("id", conn.id)
    .eq("workspace_id", conn.workspace_id);
  if (error) throw error;
  conn[field] = value;
}

async function updateRow(s: any, ws: string, rowId: string, patch: Record<string, unknown>) {
  const { error } = await s.from("youcan_orders").update(patch).eq("id", rowId).eq("workspace_id", ws);
  if (error) throw error;
}

/* Insère la ligne youcan_orders ; null si elle existe déjà (clé unique). */
async function claim(s: any, conn: YouCanConnectionRow, row: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await s
    .from("youcan_orders")
    .insert({ workspace_id: conn.workspace_id, connection_id: conn.id, ...row })
    .select("id")
    .single();
  if (error?.code === "23505") return null;
  if (error) throw error;
  return data.id;
}

async function productFor(s: any, ws: string, line: MappedLine, currency: string): Promise<string> {
  const link = () =>
    s
      .from("youcan_products")
      .select("product_id")
      .eq("workspace_id", ws)
      .eq("youcan_product_id", line.youcanProductId)
      .maybeSingle();
  const { data: found, error: fe } = await link();
  if (fe) throw fe;
  if (found) return found.product_id;
  const { data: product, error: pe } = await s
    .from("products")
    .insert({
      workspace_id: ws,
      name: line.productName,
      slug: slugify(line.productName) + "-" + slugSuffix(),
      sku: line.sku,
      price: line.unitPrice,
      currency,
      is_active: true,
      image_urls: line.image ? [line.image] : [],
      features: [],
      benefits: [],
      specifications: {},
    })
    .select("id")
    .single();
  if (pe) throw pe;
  const { error: le } = await s
    .from("youcan_products")
    .insert({ workspace_id: ws, youcan_product_id: line.youcanProductId, product_id: product.id });
  if (le?.code !== "23505") {
    if (le) throw le;
    return product.id;
  }
  // Un import concurrent a créé le lien entre-temps : on garde le sien et on retire notre doublon.
  await s.from("products").delete().eq("id", product.id).eq("workspace_id", ws);
  const { data: again, error: ae } = await link();
  if (ae) throw ae;
  return again.product_id;
}

type Created = { leadId: string | null; orderIds: string[] };

// Remplit `created` au fur et à mesure, pour pouvoir nettoyer en cas d'échec.
async function createOrders(s: any, ws: string, m: MappedOrder, createdAt: string, created: Created) {
  const productIds: string[] = [];
  for (const line of m.lines) productIds.push(await productFor(s, ws, line, m.currency));
  const first = m.lines[0];
  const snapshot = { source: "youcan", youcan_order_id: m.youcanOrderId, ref: m.ref };
  const { data: lead, error: le } = await s
    .from("leads")
    .insert({
      workspace_id: ws,
      product_id: productIds[0],
      full_name: m.customer.fullName,
      phone_raw: m.customer.phoneRaw,
      phone_e164: m.customer.phoneE164,
      email: m.customer.email,
      city_name: m.customer.city,
      address: m.customer.address,
      quantity: m.lines.reduce((n, l) => n + l.quantity, 0),
      unit_price: first.unitPrice,
      shipping_price: first.shippingPrice,
      discount: first.discount,
      total_price: m.lines.reduce((n, l) => n + lineTotal(l), 0),
      currency: m.currency,
      status: "NEW",
      notes: `Commande YouCan #${m.ref}`,
      offer_snapshot: snapshot,
      created_at: createdAt,
    })
    .select("id")
    .single();
  if (le) throw le;
  created.leadId = lead.id;
  const orderIds = created.orderIds;
  for (const [i, line] of m.lines.entries()) {
    const { data: order, error: oe } = await s
      .from("orders")
      .insert({
        workspace_id: ws,
        lead_id: lead.id,
        product_id: productIds[i],
        quantity: line.quantity,
        unit_price: line.unitPrice,
        subtotal: line.unitPrice * line.quantity,
        shipping_price: line.shippingPrice,
        discount: line.discount,
        total: lineTotal(line),
        currency: m.currency,
        shipment_status: "PENDING",
        payment_method: "COD",
        carrier_payload: snapshot,
        created_at: createdAt,
      })
      .select("id")
      .single();
    if (oe) throw oe;
    orderIds.push(order.id);
  }
  const { error: he } = await s.from("order_status_history").insert(
    orderIds.map((id) => ({
      workspace_id: ws,
      order_id: id,
      source: "YOUCAN",
      status: "CREATED",
      note: `Importée de YouCan #${m.ref}`,
    })),
  );
  if (he) throw he;
}

// Nettoyage après un échec : retire ce qui a été créé puis la réservation, pour qu'un nouvel essai réimporte.
// S'arrête au premier échec (la réservation reste alors, évitant un doublon) ; produits et liens sont conservés.
async function rollback(s: any, ws: string, rowId: string, created: Created) {
  const steps: (() => PromiseLike<{ error: any }>)[] = [];
  if (created.orderIds.length) {
    steps.push(() => s.from("order_status_history").delete().eq("workspace_id", ws).in("order_id", created.orderIds));
    steps.push(() => s.from("orders").delete().eq("workspace_id", ws).in("id", created.orderIds));
  }
  if (created.leadId) steps.push(() => s.from("leads").delete().eq("workspace_id", ws).eq("id", created.leadId));
  steps.push(() => s.from("youcan_orders").delete().eq("workspace_id", ws).eq("id", rowId));
  try {
    for (const step of steps) {
      const { error } = await step();
      if (error) throw error;
    }
  } catch (e) {
    reportError(e, "youcan/import");
  }
}

async function cancelImported(s: any, ws: string, row: any, m: MappedOrder): Promise<ImportResult> {
  const { data: orders, error } = await s
    .from("orders")
    .select("id,shipment_status,tracking_number")
    .eq("workspace_id", ws)
    .in("id", row.order_ids);
  if (error) throw error;
  // Une commande avec numéro de suivi est déjà chez Ozon : on n'y touche pas.
  const pending = (orders || [])
    .filter((o: any) => o.shipment_status === "PENDING" && o.tracking_number == null)
    .map((o: any) => o.id);
  if (pending.length) {
    const { error: ue } = await s
      .from("orders")
      .update({ shipment_status: "CANCELLED" })
      .eq("workspace_id", ws)
      .eq("shipment_status", "PENDING")
      .is("tracking_number", null)
      .in("id", pending);
    if (ue) throw ue;
    const { error: he } = await s.from("order_status_history").insert(
      pending.map((id: string) => ({
        workspace_id: ws,
        order_id: id,
        source: "YOUCAN",
        status: "CANCELLED",
        note: "Annulée dans YouCan",
      })),
    );
    if (he) throw he;
  }
  // Le lead n'est annulé que si toutes ses commandes le sont (aucune expédiée ou livrée).
  const allCancelled = (orders || []).every((o: any) => pending.includes(o.id) || o.shipment_status === "CANCELLED");
  if (row.lead_id && allCancelled) {
    const { error: le } = await s
      .from("leads")
      .update({ status: "CANCELLED" })
      .eq("id", row.lead_id)
      .eq("workspace_id", ws);
    if (le) throw le;
  }
  await updateRow(s, ws, row.id, { status: "cancelled", youcan_updated_at: m.updatedAt || null });
  return { result: "cancelled", orderIds: pending };
}

export async function importYouCanOrder(s: any, conn: YouCanConnectionRow, order: any): Promise<ImportResult> {
  const ws = conn.workspace_id;
  const youcanOrderId = String(order?.id ?? "").trim();
  if (!youcanOrderId) throw new Error("youcan_order_without_id");
  const mapped = mapYouCanOrder(order);

  if ("skip" in mapped) {
    const row = { youcan_order_id: youcanOrderId, youcan_ref: order?.ref != null ? String(order.ref) : null };
    if (!(await claim(s, conn, { ...row, status: "skipped", reason: mapped.skip }))) return DUPLICATE;
    await bump(s, conn, "skipped_count");
    return SKIPPED;
  }

  const { data: existing, error: ee } = await s
    .from("youcan_orders")
    .select("id,status,lead_id,order_ids")
    .eq("workspace_id", ws)
    .eq("youcan_order_id", youcanOrderId)
    .maybeSingle();
  if (ee) throw ee;
  if (existing) {
    // order_ids vide : l'import est encore en cours, l'annulation sera vue au prochain passage.
    if (!mapped.cancelled || existing.status !== "imported" || !existing.order_ids?.length) return DUPLICATE;
    return cancelImported(s, ws, existing, mapped);
  }

  const base = { youcan_order_id: youcanOrderId, youcan_ref: mapped.ref, youcan_updated_at: mapped.updatedAt || null };
  if (mapped.cancelled) {
    if (!(await claim(s, conn, { ...base, status: "skipped", reason: "cancelled" }))) return DUPLICATE;
    await bump(s, conn, "skipped_count");
    return SKIPPED;
  }

  const rowId = await claim(s, conn, { ...base, status: "imported" });
  if (!rowId) return DUPLICATE;

  const createdAt = orderDate(mapped.createdAt);
  const created: Created = { leadId: null, orderIds: [] };
  try {
    // Abonnement inactif : rien n'est importé. Le compte mensuel ne concerne que les commandes de ce mois-ci.
    const countMonth = new Date(createdAt) >= monthStartUtc();
    const remaining = await remainingOrderQuota(s, ws, { countMonth });
    if (remaining !== null && remaining < mapped.lines.length) {
      await updateRow(s, ws, rowId, { status: "skipped", reason: "quota" });
      await bump(s, conn, "skipped_count").catch((e) => reportError(e, "youcan/import"));
      return SKIPPED;
    }
    await createOrders(s, ws, mapped, createdAt, created);
    await updateRow(s, ws, rowId, { status: "imported", lead_id: created.leadId, order_ids: created.orderIds });
  } catch (e) {
    await rollback(s, ws, rowId, created);
    throw e;
  }
  for (const id of created.orderIds) {
    // Blacklist / attribution : une erreur ici ne doit pas faire échouer un import déjà enregistré.
    await afterPublicOrder(s, id).catch((e) => reportError(e, "youcan/import"));
  }
  // Compteur seulement : l'import est déjà enregistré.
  await bump(s, conn, "imported_count").catch((e) => reportError(e, "youcan/import"));
  return { result: "imported", orderIds: created.orderIds };
}
