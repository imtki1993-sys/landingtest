import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./helpers/fake-db";

vi.mock("next/server", async (orig) => ({ ...(await orig<any>()), after: (fn: any) => fn() }));
let db: any;
vi.mock("@landpro/core/server-auth", () => ({ adminDb: () => db }));
const reportError = vi.fn();
vi.mock("@landpro/core/monitoring", () => ({ reportError: (...a: any[]) => reportError(...a) }));
const getOrder = vi.fn();
vi.mock("@landpro/core/youcan/client", () => ({ getOrder: (...a: any[]) => getOrder(...a) }));
const importYouCanOrder = vi.fn();
vi.mock("@landpro/core/youcan/import-order", () => ({ importYouCanOrder: (...a: any[]) => importYouCanOrder(...a) }));

vi.stubEnv("YOUCAN_CLIENT_SECRET", "csecret");
const { POST } = await import("../app/api/youcan/webhook/[id]/route");

const sign = (body: string, secret = "csecret") => createHmac("sha256", secret).update(body).digest("hex");
function call(payload: any, opts: { id?: string; sig?: string | null; raw?: string } = {}) {
  const raw = opts.raw ?? JSON.stringify(payload);
  const headers: Record<string, string> = {};
  if (opts.sig !== null) headers["x-youcan-signature"] = opts.sig ?? sign(raw);
  return POST(new Request("https://landpro.online/api/youcan/webhook/c1", { method: "POST", body: raw, headers }), {
    params: Promise.resolve({ id: opts.id ?? "c1" }),
  });
}
const event = (extra: any = {}) => ({ event_name: "order.created", data: { id: "o1", store_id: "st1", ...extra } });
let tables: Record<string, any[]>;

beforeEach(() => {
  vi.clearAllMocks();
  tables = { youcan_connections: [{ id: "c1", workspace_id: "ws-A", status: "connected", store_id: "st1" }] };
  db = fakeDb(tables).db;
  getOrder.mockResolvedValue({ id: "o1" });
  importYouCanOrder.mockResolvedValue({ result: "imported", orderIds: ["x"] });
});

describe("webhook YouCan", () => {
  it("refuse une signature invalide", async () => {
    const res = await call(event(), { sig: "bad" });
    expect(res.status).toBe(401);
    expect(importYouCanOrder).not.toHaveBeenCalled();
    expect((await call(event(), { sig: null })).status).toBe(401);
  });

  it("repond 400 si le JSON est invalide", async () => {
    expect((await call(null, { raw: "{nope" })).status).toBe(400);
  });

  it("repond 410 pour une connexion inconnue ou deconnectee", async () => {
    expect((await call(event(), { id: "zzz" })).status).toBe(410);
    tables.youcan_connections[0].status = "disconnected";
    expect((await call(event())).status).toBe(410);
  });

  it("importe une commande valide", async () => {
    const res = await call(event());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(getOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "c1" }), "o1");
    expect(importYouCanOrder).toHaveBeenCalledTimes(1);
    expect(importYouCanOrder.mock.calls[0][2]).toEqual({ id: "o1" });
  });

  it("refuse un store_id different", async () => {
    const res = await call(event({ store_id: "other" }));
    expect(res.status).toBe(401);
    expect(importYouCanOrder).not.toHaveBeenCalled();
  });

  it("enregistre le store_id manquant", async () => {
    tables.youcan_connections[0].store_id = null;
    expect((await call(event())).status).toBe(200);
    expect(tables.youcan_connections[0].store_id).toBe("st1");
  });

  it("ignore les autres sujets et les commandes sans id", async () => {
    expect((await call({ event_name: "product.created", data: { id: "p" } })).status).toBe(200);
    expect((await call({ event_name: "order.updated", data: {} })).status).toBe(200);
    expect(importYouCanOrder).not.toHaveBeenCalled();
  });

  it("rapporte les erreurs d'arriere-plan sans casser la reponse", async () => {
    getOrder.mockRejectedValue(new Error("boom"));
    expect((await call(event())).status).toBe(200);
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), "api/youcan/webhook");
  });

  it("repond 500 (pas 410) si la lecture de la connexion echoue", async () => {
    const fail: any = {
      eq: () => fail,
      select: () => fail,
      maybeSingle: async () => ({ data: null, error: { message: "db down" } }),
    };
    db = { from: () => fail };
    expect((await call(event())).status).toBe(500);
    expect(importYouCanOrder).not.toHaveBeenCalled();
  });

  it("repond 500 si l'enregistrement du store_id echoue", async () => {
    tables.youcan_connections[0].store_id = null;
    const ok = db;
    db = {
      from: (t: string) => {
        const q = ok.from(t);
        return { ...q, update: () => ({ eq: () => ({ eq: async () => ({ error: { message: "write failed" } }) }) }) };
      },
    };
    expect((await call(event())).status).toBe(500);
    expect(importYouCanOrder).not.toHaveBeenCalled();
  });
});
