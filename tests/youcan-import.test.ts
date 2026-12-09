import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/youcan-order.json";
import { fakeDb } from "./helpers/fake-db";

const afterPublicOrder = vi.fn(async () => {});
vi.mock("@landpro/core/team", () => ({ afterPublicOrder: (...a: any[]) => (afterPublicOrder as any)(...a) }));
const reportError = vi.fn();
vi.mock("@landpro/core/monitoring", () => ({ reportError: (...a: any[]) => reportError(...a) }));

import { importYouCanOrder } from "@landpro/core/youcan/import-order";
import { remainingOrderQuota } from "@landpro/core/order-quota";

const WS = "ws-1";
const clone = () => JSON.parse(JSON.stringify(fixture));

function twoLineOrder() {
  const o = clone();
  const v = JSON.parse(JSON.stringify(o.variants[0]));
  v.price = 25;
  v.quantity = 2;
  v.variant.values = ["Rouge", "XL"];
  v.variant.sku = "SKU-2";
  v.variant.product.id = "prod-2";
  v.variant.product.name = "Second product";
  v.variant.product.thumbnail = null;
  o.variants.push(v);
  o.total = 90;
  return o;
}

function setup(extra: Record<string, any[]> = {}) {
  const conn: any = { id: "conn-1", workspace_id: WS, imported_count: 0, skipped_count: 0 };
  const tables: Record<string, any[]> = {
    youcan_connections: [{ ...conn }],
    youcan_orders: [],
    youcan_products: [],
    products: [],
    leads: [],
    orders: [],
    order_status_history: [],
    workspace_subscriptions: [],
    ...extra,
  };
  const { db, log } = fakeDb(tables, {
    unique: {
      youcan_orders: ["workspace_id", "youcan_order_id"],
      youcan_products: ["workspace_id", "youcan_product_id"],
    },
  });
  return { db, log, tables, conn };
}

beforeEach(() => {
  afterPublicOrder.mockReset();
  afterPublicOrder.mockImplementation(async () => {});
  reportError.mockClear();
});

describe("importYouCanOrder", () => {
  it("imports a two-line order as 1 lead, 2 orders, 2 history rows, 2 products and 2 links", async () => {
    const { db, log, tables, conn } = setup();
    const r = await importYouCanOrder(db, conn, twoLineOrder());

    expect(r.result).toBe("imported");
    expect(r.orderIds).toHaveLength(2);
    expect(tables.leads).toHaveLength(1);
    expect(tables.orders).toHaveLength(2);
    expect(tables.order_status_history).toHaveLength(2);
    expect(tables.products).toHaveLength(2);
    expect(tables.youcan_products).toHaveLength(2);
    for (const t of ["leads", "orders", "order_status_history", "products", "youcan_products", "youcan_orders"])
      for (const row of tables[t]) expect(row.workspace_id).toBe(WS);

    const lead = tables.leads[0];
    expect(lead).toMatchObject({
      status: "NEW",
      full_name: "Sara Alaoui",
      phone_e164: "+212612345678",
      quantity: 3,
      unit_price: 40,
      total_price: 90,
      notes: "Commande YouCan #021",
      offer_snapshot: { source: "youcan", youcan_order_id: fixture.id, ref: "021" },
    });
    expect(tables.orders[0]).toMatchObject({
      lead_id: lead.id,
      quantity: 1,
      unit_price: 40,
      subtotal: 40,
      total: 40,
      shipment_status: "PENDING",
      payment_method: "COD",
      carrier_payload: { source: "youcan", youcan_order_id: fixture.id, ref: "021" },
    });
    expect(tables.orders[1]).toMatchObject({ quantity: 2, unit_price: 25, subtotal: 50, total: 50 });
    expect(tables.orders[0].order_number).toBeUndefined();
    expect(tables.order_status_history[0]).toMatchObject({
      source: "YOUCAN",
      status: "CREATED",
      note: "Importée de YouCan #021",
    });
    expect(tables.products[1]).toMatchObject({
      name: "Second product",
      price: 25,
      sku: "SKU-2",
      is_active: true,
      image_urls: [],
      features: [],
      benefits: [],
      specifications: {},
    });
    expect(tables.products[1].slug).toMatch(/^second-product-\d{5}-[a-z0-9]{4}$/);
    expect(tables.products[0].image_urls).toEqual([fixture.variants[0].variant.product.thumbnail]);

    expect(tables.youcan_orders[0]).toMatchObject({
      status: "imported",
      connection_id: "conn-1",
      youcan_ref: "021",
      lead_id: lead.id,
      order_ids: r.orderIds,
    });
    expect(tables.youcan_connections[0].imported_count).toBe(1);
    expect(tables.youcan_connections[0].updated_at).toBeTruthy();
    expect(conn.imported_count).toBe(1);
    expect(afterPublicOrder).toHaveBeenCalledTimes(2);
    expect(afterPublicOrder).toHaveBeenCalledWith(db, r.orderIds[0]);

    // Isolation : chaque requête est filtrée par le workspace de la connexion (sauf les insertions).
    for (const entry of log.filter((l) => l.op !== "insert")) expect(entry.filters.workspace_id).toBe(WS);
  });

  it("returns duplicate on a second import and creates nothing", async () => {
    const { db, tables, conn } = setup();
    await importYouCanOrder(db, conn, twoLineOrder());
    const r = await importYouCanOrder(db, conn, twoLineOrder());
    expect(r).toEqual({ result: "duplicate", orderIds: [] });
    expect(tables.leads).toHaveLength(1);
    expect(tables.orders).toHaveLength(2);
    expect(tables.products).toHaveLength(2);
    expect(tables.youcan_orders).toHaveLength(1);
    expect(conn.imported_count).toBe(1);
  });

  it("returns duplicate when the claim insert hits the unique key (concurrent run)", async () => {
    const { db, tables, conn } = setup();
    const race: any = {
      from: (t: string) => {
        const q = db.from(t);
        if (t !== "youcan_orders") return q;
        // Le select ne voit rien, mais une autre exécution a déjà inséré la ligne.
        return {
          ...q,
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
          insert: (row: any) => {
            tables.youcan_orders.push({ ...row, id: "other" });
            return db.from(t).insert(row);
          },
        };
      },
    };
    const r = await importYouCanOrder(race, conn, twoLineOrder());
    expect(r).toEqual({ result: "duplicate", orderIds: [] });
    expect(tables.leads).toHaveLength(0);
  });

  it("reuses the product_id of an existing link", async () => {
    const productId = fixture.variants[0].variant.product.id;
    const { db, tables, conn } = setup({
      products: [{ id: "existing-product", workspace_id: WS, name: "Déjà là" }],
      youcan_products: [{ workspace_id: WS, youcan_product_id: productId, product_id: "existing-product" }],
    });
    const r = await importYouCanOrder(db, conn, clone());
    expect(r.result).toBe("imported");
    expect(tables.products).toHaveLength(1);
    expect(tables.orders[0].product_id).toBe("existing-product");
    expect(tables.leads[0].product_id).toBe("existing-product");
  });

  it("does not reuse a link that belongs to another workspace", async () => {
    const productId = fixture.variants[0].variant.product.id;
    const { db, tables, conn } = setup({
      youcan_products: [{ workspace_id: "ws-other", youcan_product_id: productId, product_id: "foreign" }],
    });
    await importYouCanOrder(db, conn, clone());
    expect(tables.orders[0].product_id).not.toBe("foreign");
    expect(tables.products).toHaveLength(1);
  });

  it("skips with reason quota when the remaining quota is below the number of lines", async () => {
    const { db, tables, conn } = setup({
      workspace_subscriptions: [{ workspace_id: WS, status: "active", order_monthly_limit: 1 }],
    });
    const o = twoLineOrder();
    o.created_at = new Date().toISOString();
    const r = await importYouCanOrder(db, conn, o);
    expect(r).toEqual({ result: "skipped", orderIds: [] });
    expect(tables.youcan_orders[0]).toMatchObject({ status: "skipped", reason: "quota" });
    expect(tables.leads).toHaveLength(0);
    expect(tables.orders).toHaveLength(0);
    expect(tables.products).toHaveLength(0);
    expect(conn.skipped_count).toBe(1);
    expect(tables.youcan_connections[0].skipped_count).toBe(1);
  });

  it("skips with reason no_phone when the order has no phone", async () => {
    const o = clone();
    o.customer.phone = null;
    if (o.shipping?.address) o.shipping.address.phone = null;
    const { db, tables, conn } = setup();
    const r = await importYouCanOrder(db, conn, o);
    expect(r).toEqual({ result: "skipped", orderIds: [] });
    expect(tables.youcan_orders[0]).toMatchObject({ workspace_id: WS, status: "skipped", reason: "no_phone" });
    expect(tables.leads).toHaveLength(0);
    expect(conn.skipped_count).toBe(1);
    // Rejouer une commande déjà ignorée : duplicate.
    expect(await importYouCanOrder(db, conn, o)).toEqual({ result: "duplicate", orderIds: [] });
    expect(conn.skipped_count).toBe(1);
  });

  it("records a cancelled order that was never imported as skipped/cancelled and creates nothing", async () => {
    const o = clone();
    o.status_object.slug = "canceled";
    const { db, tables, conn } = setup();
    const r = await importYouCanOrder(db, conn, o);
    expect(r).toEqual({ result: "skipped", orderIds: [] });
    expect(tables.youcan_orders[0]).toMatchObject({ status: "skipped", reason: "cancelled" });
    expect(tables.leads).toHaveLength(0);
    expect(tables.orders).toHaveLength(0);
  });

  it("cancels PENDING orders of an imported order and leaves a DELIVERED one unchanged", async () => {
    const { db, log, tables, conn } = setup();
    const first = await importYouCanOrder(db, conn, twoLineOrder());
    tables.orders[1].shipment_status = "DELIVERED";
    const cancelled = twoLineOrder();
    cancelled.status_object.slug = "canceled";
    const before = log.length;

    const r = await importYouCanOrder(db, conn, cancelled);
    expect(r).toEqual({ result: "cancelled", orderIds: [first.orderIds[0]] });
    expect(tables.orders[0].shipment_status).toBe("CANCELLED");
    expect(tables.orders[1].shipment_status).toBe("DELIVERED");
    const history = tables.order_status_history.filter((h) => h.status === "CANCELLED");
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      workspace_id: WS,
      order_id: first.orderIds[0],
      source: "YOUCAN",
      note: "Annulée dans YouCan",
    });
    // Une commande est livrée : le lead garde son statut.
    expect(tables.leads[0].status).toBe("NEW");
    expect(tables.youcan_orders[0].status).toBe("cancelled");
    for (const entry of log.slice(before).filter((l) => l.op !== "insert")) expect(entry.filters.workspace_id).toBe(WS);

    // Une deuxième annulation ne fait plus rien.
    expect(await importYouCanOrder(db, conn, cancelled)).toEqual({ result: "duplicate", orderIds: [] });
  });

  it("cancels the lead when every linked order ends up CANCELLED", async () => {
    const { db, tables, conn } = setup();
    const first = await importYouCanOrder(db, conn, twoLineOrder());
    const cancelled = twoLineOrder();
    cancelled.status_object.slug = "canceled";
    const r = await importYouCanOrder(db, conn, cancelled);
    expect(r).toEqual({ result: "cancelled", orderIds: first.orderIds });
    expect(tables.orders.map((o) => o.shipment_status)).toEqual(["CANCELLED", "CANCELLED"]);
    expect(tables.leads[0].status).toBe("CANCELLED");
  });

  it("keeps the result imported and reports when afterPublicOrder fails", async () => {
    afterPublicOrder.mockImplementation(async () => {
      throw new Error("assign failed");
    });
    const { db, tables, conn } = setup();
    const r = await importYouCanOrder(db, conn, twoLineOrder());
    expect(r.result).toBe("imported");
    expect(r.orderIds).toHaveLength(2);
    expect(afterPublicOrder).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: "assign failed" }), "youcan/import");
    expect(tables.youcan_orders[0].status).toBe("imported");
  });

  it("cleans up the lead and claim and rethrows when the lead insert fails, so a retry can import", async () => {
    const { db, tables, conn } = setup();
    const failing: any = {
      from: (t: string) =>
        t === "leads"
          ? { insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: "boom" } }) }) }) }
          : db.from(t),
    };
    await expect(importYouCanOrder(failing, conn, clone())).rejects.toMatchObject({ message: "boom" });
    expect(tables.youcan_orders).toHaveLength(0);
    expect(tables.products).toHaveLength(1);
    expect(tables.youcan_products).toHaveLength(1);
    expect(afterPublicOrder).not.toHaveBeenCalled();
    // Nouvel essai : la commande est importée normalement.
    const r = await importYouCanOrder(db, conn, clone());
    expect(r.result).toBe("imported");
    expect(tables.leads).toHaveLength(1);
  });

  it("deletes created orders, history and lead when a late step fails", async () => {
    const { db, log, tables, conn } = setup();
    const failing: any = {
      from: (t: string) =>
        t === "order_status_history"
          ? { ...db.from(t), insert: async () => ({ data: null, error: { message: "history down" } }) }
          : db.from(t),
    };
    const before = log.length;
    await expect(importYouCanOrder(failing, conn, twoLineOrder())).rejects.toMatchObject({ message: "history down" });
    expect(tables.orders).toHaveLength(0);
    expect(tables.leads).toHaveLength(0);
    expect(tables.youcan_orders).toHaveLength(0);
    expect(tables.products).toHaveLength(2);
    expect(tables.youcan_products).toHaveLength(2);
    expect(conn.imported_count).toBe(0);
    const deletes = log.slice(before).filter((l) => l.op === "delete");
    expect(deletes.map((d) => d.table)).toEqual(["order_status_history", "orders", "leads", "youcan_orders"]);
    for (const d of deletes) expect(d.filters.workspace_id).toBe(WS);
  });

  it("reports a cleanup failure, keeps the claim and rethrows the original error", async () => {
    const { db, tables, conn } = setup();
    const failing: any = {
      from: (t: string) => {
        if (t === "order_status_history")
          return { ...db.from(t), insert: async () => ({ data: null, error: { message: "history down" } }) };
        if (t === "orders")
          return {
            ...db.from(t),
            delete: () => ({ eq: () => ({ in: async () => ({ error: { message: "delete down" } }) }) }),
          };
        return db.from(t);
      },
    };
    await expect(importYouCanOrder(failing, conn, clone())).rejects.toMatchObject({ message: "history down" });
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: "delete down" }), "youcan/import");
    expect(tables.youcan_orders).toHaveLength(1);
  });

  it("dates the lead and orders with the YouCan order date and skips the quota for previous months", async () => {
    const { db, tables, conn } = setup({
      workspace_subscriptions: [{ workspace_id: WS, status: "active", order_monthly_limit: 1 }],
    });
    const r = await importYouCanOrder(db, conn, twoLineOrder());
    expect(r.result).toBe("imported");
    const date = new Date(fixture.created_at).toISOString();
    expect(tables.leads[0].created_at).toBe(date);
    expect(tables.orders.map((o) => o.created_at)).toEqual([date, date]);
  });

  it("skips an order from a previous month with reason quota when the subscription is inactive", async () => {
    const { db, tables, conn } = setup({
      workspace_subscriptions: [{ workspace_id: WS, status: "past_due", order_monthly_limit: 100 }],
    });
    const o = twoLineOrder();
    const lastMonth = new Date();
    lastMonth.setUTCDate(1);
    lastMonth.setUTCDate(0);
    o.created_at = lastMonth.toISOString();
    expect(await importYouCanOrder(db, conn, o)).toEqual({ result: "skipped", orderIds: [] });
    expect(tables.youcan_orders[0]).toMatchObject({ status: "skipped", reason: "quota" });
    expect(tables.leads).toHaveLength(0);
    expect(tables.orders).toHaveLength(0);
  });

  it("falls back to now when the YouCan date is missing or invalid", async () => {
    const { db, tables, conn } = setup();
    const o = clone();
    o.created_at = "pas une date";
    const t0 = Date.now();
    await importYouCanOrder(db, conn, o);
    const stamp = new Date(tables.leads[0].created_at).getTime();
    expect(stamp).toBeGreaterThanOrEqual(t0 - 1000);
    expect(new Date(tables.orders[0].created_at).getTime()).toBeGreaterThanOrEqual(t0 - 1000);
  });

  it("leaves a PENDING order that already has a tracking number untouched on cancel", async () => {
    const { db, log, tables, conn } = setup();
    const first = await importYouCanOrder(db, conn, twoLineOrder());
    tables.orders[1].tracking_number = "OZ123";
    const cancelled = twoLineOrder();
    cancelled.status_object.slug = "canceled";
    const before = log.length;
    const r = await importYouCanOrder(db, conn, cancelled);
    expect(r).toEqual({ result: "cancelled", orderIds: [first.orderIds[0]] });
    expect(tables.orders[0].shipment_status).toBe("CANCELLED");
    expect(tables.orders[1].shipment_status).toBe("PENDING");
    expect(tables.leads[0].status).toBe("NEW");
    const upd = log.slice(before).find((l) => l.table === "orders" && l.op === "update")!;
    expect(upd.filters).toMatchObject({ workspace_id: WS, shipment_status: "PENDING", tracking_number: null });
  });

  it("returns duplicate without changes when a cancel arrives while the import is in progress", async () => {
    const o = clone();
    const { db, tables, conn } = setup({
      youcan_orders: [{ id: "row-1", workspace_id: WS, youcan_order_id: String(o.id), status: "imported" }],
    });
    o.status_object.slug = "canceled";
    expect(await importYouCanOrder(db, conn, o)).toEqual({ result: "duplicate", orderIds: [] });
    expect(tables.youcan_orders[0].status).toBe("imported");
    expect(tables.order_status_history).toHaveLength(0);
  });

  it("sets status imported in the final row update", async () => {
    const { db, conn } = setup();
    const patches: any[] = [];
    const spy: any = {
      from: (t: string) => {
        const q = db.from(t);
        if (t !== "youcan_orders") return q;
        return { ...q, update: (patch: any) => (patches.push(patch), q.update(patch)) };
      },
    };
    const r = await importYouCanOrder(spy, conn, clone());
    expect(patches).toEqual([{ status: "imported", lead_id: expect.any(String), order_ids: r.orderIds }]);
  });

  it("still runs afterPublicOrder and reports when the counter update fails", async () => {
    const { db, tables, conn } = setup();
    const failing: any = {
      from: (t: string) =>
        t === "youcan_connections"
          ? { update: () => ({ eq: () => ({ eq: async () => ({ error: { message: "counter down" } }) }) }) }
          : db.from(t),
    };
    const r = await importYouCanOrder(failing, conn, twoLineOrder());
    expect(r.result).toBe("imported");
    expect(afterPublicOrder).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: "counter down" }), "youcan/import");
    expect(tables.youcan_orders[0].status).toBe("imported");
  });
});

describe("remainingOrderQuota", () => {
  it("with countMonth false: 0 when inactive, null when active even over the limit", async () => {
    const now = new Date().toISOString();
    const inactive = setup({
      workspace_subscriptions: [{ workspace_id: WS, status: "canceled", order_monthly_limit: 5 }],
    });
    expect(await remainingOrderQuota(inactive.db, WS, { countMonth: false })).toBe(0);
    const active = setup({
      workspace_subscriptions: [{ workspace_id: WS, status: "active", order_monthly_limit: 1 }],
      orders: [{ workspace_id: WS, created_at: now }],
    });
    expect(await remainingOrderQuota(active.db, WS, { countMonth: false })).toBeNull();
  });

  it("returns null without a limit", async () => {
    const { db } = setup();
    expect(await remainingOrderQuota(db, WS)).toBeNull();
  });

  it("returns 0 when the subscription is not active or trialing", async () => {
    const { db } = setup({
      workspace_subscriptions: [{ workspace_id: WS, status: "past_due", order_monthly_limit: 0 }],
    });
    expect(await remainingOrderQuota(db, WS)).toBe(0);
  });

  it("subtracts this month's orders of the workspace from the limit", async () => {
    const now = new Date().toISOString();
    const { db } = setup({
      workspace_subscriptions: [{ workspace_id: WS, status: "trialing", order_monthly_limit: 5 }],
      orders: [
        { workspace_id: WS, created_at: now },
        { workspace_id: WS, created_at: now },
        { workspace_id: WS, created_at: "2000-01-01T00:00:00.000Z" },
        { workspace_id: "ws-other", created_at: now },
      ],
    });
    expect(await remainingOrderQuota(db, WS)).toBe(3);
  });
});
