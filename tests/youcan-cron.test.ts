import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./helpers/fake-db";

let db: any;
vi.mock("@landpro/core/ozon", () => ({ serviceDb: () => db }));
const reportError = vi.fn();
vi.mock("@landpro/core/monitoring", () => ({ reportError: (...a: any[]) => reportError(...a) }));
const listOrders = vi.fn();
const refreshConnection = vi.fn();
const subscribe = vi.fn();
const unsubscribe = vi.fn();
vi.mock("@landpro/core/youcan/client", () => ({
  listOrders: (...a: any[]) => listOrders(...a),
  refreshConnection: (...a: any[]) => refreshConnection(...a),
  subscribe: (...a: any[]) => subscribe(...a),
  unsubscribe: (...a: any[]) => unsubscribe(...a),
}));
const importYouCanOrder = vi.fn();
vi.mock("@landpro/core/youcan/import-order", () => ({ importYouCanOrder: (...a: any[]) => importYouCanOrder(...a) }));

vi.stubEnv("CRON_SECRET", "s3cret");
const { GET } = await import("../app/api/cron/youcan-sync/route");

const call = (auth: string | null = "Bearer s3cret") =>
  GET(new Request("https://landpro.online/api/cron/youcan-sync", { headers: auth ? { authorization: auth } : {} }));
const SINCE = "2026-11-05T00:00:00.000Z";
const conn = (over: any = {}) => ({
  id: "c1",
  workspace_id: "w1",
  status: "importing",
  backfill_since: SINCE,
  backfill_page: 1,
  updated_at: "2026-12-01T00:00:00Z",
  token_expires_at: null,
  hook_ids: ["h1", "h2"],
  ...over,
});
let tables: Record<string, any[]>;
const row = (id = "c1") => tables.youcan_connections.find((r) => r.id === id);

beforeEach(() => {
  vi.clearAllMocks();
  tables = { youcan_connections: [conn()] };
  db = fakeDb(tables).db;
  importYouCanOrder.mockResolvedValue({ result: "imported", orderIds: ["x"] });
  listOrders.mockReset();
  listOrders.mockResolvedValue({ orders: [], totalPages: 1 });
  subscribe.mockReset();
  subscribe.mockImplementation(async (_s: any, _c: any, event: string) => `hook-${event}`);
  unsubscribe.mockReset();
  unsubscribe.mockResolvedValue(undefined);
});

describe("cron youcan-sync", () => {
  it("refuse sans le secret", async () => {
    expect((await call(null)).status).toBe(401);
    expect((await call("Bearer nope")).status).toBe(401);
    expect(listOrders).not.toHaveBeenCalled();
  });

  it("importe la page 1 puis passe a la page 2", async () => {
    listOrders.mockResolvedValue({
      orders: [
        { id: "a", created_at: "2026-12-04T00:00:00Z" },
        { id: "b", created_at: "2026-12-03T00:00:00Z" },
      ],
      totalPages: 3,
    });
    const res = await call();
    expect(await res.json()).toEqual({ ok: true, imported: 2, skipped: 0, connections: 1 });
    expect(importYouCanOrder).toHaveBeenCalledTimes(2);
    expect(listOrders.mock.calls[0][2]).toBe(1);
    expect(row().backfill_page).toBe(2);
    expect(row().status).toBe("importing");
    expect(row().last_error).toBeNull();
    expect(row().last_synced_at).toBeTruthy();
  });

  it("n'importe que les commandes recentes et termine quand une commande est plus ancienne", async () => {
    listOrders.mockResolvedValue({
      orders: [
        { id: "a", created_at: "2026-12-04T00:00:00Z" },
        { id: "old", created_at: "2026-10-01T00:00:00Z" },
      ],
      totalPages: 3,
    });
    await call();
    expect(importYouCanOrder).toHaveBeenCalledTimes(1);
    expect(importYouCanOrder.mock.calls[0][2].id).toBe("a");
    expect(row().status).toBe("connected");
  });

  it("termine a la derniere page", async () => {
    tables.youcan_connections[0].backfill_page = 3;
    listOrders.mockResolvedValue({ orders: [{ id: "a", created_at: "2026-12-04T00:00:00Z" }], totalPages: 3 });
    await call();
    expect(row().status).toBe("connected");
  });

  it("compte les resultats et continue apres une erreur d'import", async () => {
    listOrders.mockResolvedValue({
      orders: [
        { id: "a", created_at: "2026-12-04T00:00:00Z" },
        { id: "b", created_at: "2026-12-04T00:00:00Z" },
        { id: "c", created_at: "2026-12-04T00:00:00Z" },
        { id: "d", created_at: "2026-12-04T00:00:00Z" },
      ],
      totalPages: 2,
    });
    importYouCanOrder
      .mockResolvedValueOnce({ result: "skipped", orderIds: [] })
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ result: "duplicate", orderIds: [] })
      .mockResolvedValueOnce({ result: "imported", orderIds: ["x"] });
    const body = await (await call()).json();
    expect(body).toEqual({ ok: true, imported: 1, skipped: 2, connections: 1 });
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), "api/cron/youcan-sync");
    expect(row().backfill_page).toBe(2);
  });

  it("garde la page et note l'erreur si la liste echoue", async () => {
    listOrders.mockRejectedValue(new Error("youcan_http_500"));
    const res = await call();
    expect((await res.json()).ok).toBe(true);
    expect(row().backfill_page).toBe(1);
    expect(row().status).toBe("importing");
    expect(row().last_error).toBe("Import YouCan interrompu, nouvel essai au prochain passage");
  });

  it("passe a la connexion suivante si une reconnexion est requise", async () => {
    tables.youcan_connections.push(conn({ id: "c2", updated_at: "2026-12-02T00:00:00Z" }));
    listOrders.mockRejectedValueOnce(new Error("youcan_reconnect_required"));
    listOrders.mockResolvedValueOnce({ orders: [{ id: "a", created_at: "2026-12-04T00:00:00Z" }], totalPages: 1 });
    const body = await (await call()).json();
    expect(body.connections).toBe(2);
    expect(body.imported).toBe(1);
    expect(row("c1").last_error).toBeUndefined();
    expect(row("c2").status).toBe("connected");
  });

  it("renouvelle les jetons proches de l'expiration", async () => {
    const soon = new Date(Date.now() + 86400_000).toISOString();
    const later = new Date(Date.now() + 10 * 86400_000).toISOString();
    tables.youcan_connections = [
      conn({ id: "c1", status: "connected", token_expires_at: soon }),
      conn({ id: "c2", status: "connected", token_expires_at: later }),
      conn({ id: "c3", status: "connected", token_expires_at: null }),
    ];
    await call();
    expect(refreshConnection).toHaveBeenCalledTimes(1);
    expect(refreshConnection.mock.calls[0][1].id).toBe("c1");
  });

  it("continue si un renouvellement echoue", async () => {
    const soon = new Date(Date.now() + 3600_000).toISOString();
    tables.youcan_connections = [
      conn({ id: "c1", status: "connected", token_expires_at: soon }),
      conn({ id: "c2", status: "connected", token_expires_at: soon }),
    ];
    refreshConnection.mockRejectedValueOnce(new Error("youcan_reconnect_required"));
    expect((await call()).status).toBe(200);
    expect(refreshConnection).toHaveBeenCalledTimes(2);
  });

  it("s'arrete a l'echeance sans avancer la page, et renouvelle quand meme les jetons", async () => {
    const soon = new Date(Date.now() + 3600_000).toISOString();
    tables.youcan_connections.push(conn({ id: "c2", status: "connected", token_expires_at: soon }));
    listOrders.mockResolvedValue({
      orders: [
        { id: "a", created_at: "2026-12-04T00:00:00Z" },
        { id: "b", created_at: "2026-12-04T00:00:00Z" },
        { id: "c", created_at: "2026-12-04T00:00:00Z" },
      ],
      totalPages: 1,
    });
    const real = Date.now();
    let late = false;
    vi.spyOn(Date, "now").mockImplementation(() => real + (late ? 60_000 : 0));
    importYouCanOrder.mockImplementation(async () => {
      late = true;
      return { result: "imported", orderIds: ["x"] };
    });
    const res = await call();
    const imports = importYouCanOrder.mock.calls.length;
    const refreshed = refreshConnection.mock.calls.map((c) => c[1].id);
    vi.restoreAllMocks();
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(imports).toBe(1);
    expect(row().backfill_page).toBe(1);
    expect(row().status).toBe("importing");
    expect(row().last_synced_at).toBeTruthy();
    expect(refreshed).toEqual(["c2"]);
  });

  it("filet de securite : importe la page 1 des connexions connectees sans toucher a la page ni au statut", async () => {
    tables.youcan_connections = [conn({ id: "c1", status: "connected", backfill_page: 4 })];
    listOrders.mockResolvedValue({
      orders: [
        { id: "a", created_at: "2026-12-04T00:00:00Z" },
        { id: "b", created_at: "2026-12-04T00:00:00Z" },
        { id: "c", created_at: "2026-12-04T00:00:00Z" },
      ],
      totalPages: 9,
    });
    importYouCanOrder
      .mockResolvedValueOnce({ result: "imported", orderIds: ["x"] })
      .mockResolvedValueOnce({ result: "duplicate", orderIds: [] })
      .mockResolvedValueOnce({ result: "skipped", orderIds: [] });
    const body = await (await call()).json();
    expect(body).toMatchObject({ ok: true, imported: 1, skipped: 1 });
    expect(listOrders).toHaveBeenCalledTimes(1);
    expect(listOrders.mock.calls[0][1].id).toBe("c1");
    expect(listOrders.mock.calls[0][2]).toBe(1);
    expect(row().backfill_page).toBe(4);
    expect(row().status).toBe("connected");
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("filet de securite : une connexion terminee dans ce passage n'est pas relue", async () => {
    listOrders.mockResolvedValue({ orders: [{ id: "a", created_at: "2026-12-04T00:00:00Z" }], totalPages: 1 });
    await call();
    expect(row().status).toBe("connected");
    expect(listOrders).toHaveBeenCalledTimes(1);
  });

  it("filet de securite : continue apres un echec de liste ou d'import", async () => {
    tables.youcan_connections = [
      conn({ id: "c1", status: "connected" }),
      conn({ id: "c2", status: "connected", updated_at: "2026-12-02T00:00:00Z" }),
    ];
    listOrders
      .mockRejectedValueOnce(new Error("youcan_http_500"))
      .mockResolvedValueOnce({ orders: [{ id: "a" }, { id: "b" }], totalPages: 1 });
    importYouCanOrder
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ result: "imported", orderIds: ["x"] });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ imported: 1, skipped: 1 });
    expect(reportError).toHaveBeenCalledTimes(2);
    expect(row("c1").last_error).toBeUndefined();
  });

  it("reessaie l'abonnement aux webhooks quand hook_ids est vide", async () => {
    tables.youcan_connections = [
      conn({ id: "c1", status: "connected", hook_ids: [], last_error: "Webhooks YouCan non enregistrés" }),
      conn({ id: "c2", status: "connected", workspace_id: "w2", hook_ids: ["h9"] }),
    ];
    await call();
    expect(subscribe.mock.calls.map((c) => [c[1].id, c[2]])).toEqual([
      ["c1", "order.created"],
      ["c1", "order.updated"],
    ]);
    expect(row("c1").hook_ids).toEqual(["hook-order.created", "hook-order.updated"]);
    expect(row("c1").last_error).toBeNull();
    expect(row("c1").updated_at).not.toBe("2026-12-01T00:00:00Z");
    expect(row("c2").hook_ids).toEqual(["h9"]);
  });

  it("garde l'erreur webhooks et la signale si l'abonnement echoue encore", async () => {
    tables.youcan_connections = [conn({ id: "c1", status: "connected", hook_ids: [] })];
    subscribe.mockResolvedValueOnce("hook-1").mockRejectedValueOnce(new Error("youcan_http_500"));
    await call();
    expect(row().hook_ids).toEqual([]);
    expect(row().last_error).toBe("Webhooks YouCan non enregistrés");
    expect(unsubscribe.mock.calls.map((c) => c[2])).toEqual(["hook-1"]);
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), "api/cron/youcan-sync");
  });

  it("l'import de l'historique n'efface pas l'erreur webhooks tant que hook_ids est vide", async () => {
    tables.youcan_connections = [conn({ hook_ids: [], last_error: "Webhooks YouCan non enregistrés" })];
    subscribe.mockRejectedValue(new Error("youcan_http_500"));
    listOrders.mockResolvedValue({ orders: [{ id: "a", created_at: "2026-12-04T00:00:00Z" }], totalPages: 3 });
    await call();
    expect(row().backfill_page).toBe(2);
    expect(row().last_error).toBe("Webhooks YouCan non enregistrés");
    expect(subscribe).toHaveBeenCalled();
  });
});
