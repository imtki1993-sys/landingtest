import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./helpers/fake-db";
import { decryptIntegrationSecret, encryptIntegrationSecret } from "@landpro/core/integration-secrets";
import { signState } from "@landpro/core/youcan/security";

let current: { db: any; workspaceId: string } | Error;

vi.mock("@landpro/core/server-auth", () => ({
  authContext: async () => {
    if (current instanceof Error) throw current;
    return { s: current.db, workspaceId: current.workspaceId, user: { id: "u" } };
  },
}));
vi.mock("@landpro/core/monitoring", () => ({ reportError: vi.fn() }));

vi.stubEnv("YOUCAN_CLIENT_ID", "cid");
vi.stubEnv("YOUCAN_CLIENT_SECRET", "csecret");
vi.stubEnv("INTEGRATION_ENCRYPTION_KEY", "k".repeat(32));
vi.stubEnv("YOUCAN_REDIRECT_URI", "https://landpro.online/api/youcan/callback");

const status = await import("../app/api/youcan/route");
const connect = await import("../app/api/youcan/connect/route");
const callback = await import("../app/api/youcan/callback/route");

const req = (path: string, method = "GET") => new Request("https://landpro.online" + path, { method });
let state: ReturnType<typeof fakeDb>;
let fetchMock: ReturnType<typeof vi.fn>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  state = fakeDb({
    youcan_connections: [
      {
        id: "c1",
        workspace_id: "ws-A",
        status: "connected",
        store_id: "store-a",
        store_slug: "shop-a",
        access_token_enc: encryptIntegrationSecret("SECRET"),
        refresh_token_enc: encryptIntegrationSecret("SECRET2"),
        token_expires_at: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
        hook_ids: ["h1", "h2"],
        last_synced_at: null,
        last_error: null,
        imported_count: 3,
        skipped_count: 1,
        created_at: "2026-01-01T00:00:00Z",
      },
    ],
  });
  let n = 0;
  fetchMock = vi.fn(async (url: string) => {
    if (String(url).includes("/oauth/token"))
      return json({ access_token: "raw-access", refresh_token: "raw-refresh", expires_in: 3600 });
    if (String(url).includes("/resthooks/subscribe")) return json({ id: `hook-${++n}` });
    return json({});
  });
  vi.stubGlobal("fetch", fetchMock);
});

describe("api/youcan", () => {
  it("ne renvoie jamais la connexion d'un autre client ni de jetons", async () => {
    current = { db: state.db, workspaceId: "ws-B" };
    expect(await (await status.GET(req("/api/youcan"))).json()).toEqual({ connection: null });
    current = { db: state.db, workspaceId: "ws-A" };
    const body = await (await status.GET(req("/api/youcan"))).json();
    expect(body.connection.store_slug).toBe("shop-a");
    expect(JSON.stringify(body)).not.toContain("SECRET");
    expect(body.connection.access_token_enc).toBeUndefined();
  });

  it("connect redirige vers YouCan, ou /login sans session", async () => {
    current = { db: state.db, workspaceId: "ws-A" };
    const res = await connect.GET(req("/api/youcan/connect"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("seller-area.youcan.shop");
    current = new Error("Non autorisé");
    const out = await connect.GET(req("/api/youcan/connect"));
    expect(new URL(out.headers.get("location")!).pathname).toBe("/login");
  });

  it("callback refuse un state signé pour un autre client sans appel jeton", async () => {
    current = { db: state.db, workspaceId: "ws-B" };
    const res = await callback.GET(req(`/api/youcan/callback?code=x&state=${signState("ws-A")}`));
    expect(res.headers.get("location")).toBe("https://landpro.online/settings?youcan=error");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("callback redirige access_denied vers denied", async () => {
    current = { db: state.db, workspaceId: "ws-B" };
    const res = await callback.GET(req("/api/youcan/callback?error=access_denied"));
    expect(res.headers.get("location")).toBe("https://landpro.online/settings?youcan=denied");
  });

  it("callback valide chiffre les jetons et enregistre deux webhooks", async () => {
    current = { db: state.db, workspaceId: "ws-B" };
    const res = await callback.GET(req(`/api/youcan/callback?code=x&state=${signState("ws-B")}`));
    expect(res.headers.get("location")).toBe("https://landpro.online/settings?youcan=connected");
    const row = (await state.db.from("youcan_connections").select("*").eq("workspace_id", "ws-B").maybeSingle()).data;
    expect(row.status).toBe("importing");
    expect(row.access_token_enc).not.toBe("raw-access");
    expect(decryptIntegrationSecret(row.access_token_enc)).toBe("raw-access");
    expect(row.hook_ids).toEqual(["hook-1", "hook-2"]);
    expect(row.backfill_page).toBe(1);
  });

  it("callback efface store_id et store_slug pour réapprendre la boutique (autre boutique reconnectée)", async () => {
    current = { db: state.db, workspaceId: "ws-A" };
    const res = await callback.GET(req(`/api/youcan/callback?code=x&state=${signState("ws-A")}`));
    expect(res.headers.get("location")).toBe("https://landpro.online/settings?youcan=connected");
    const row = (await state.db.from("youcan_connections").select("*").eq("workspace_id", "ws-A").maybeSingle()).data;
    expect(row.id).toBe("c1");
    expect(row.store_id).toBeNull();
    expect(row.store_slug).toBeNull();
    expect(row.status).toBe("importing");
  });

  it("GET renvoie last_error", async () => {
    const stored = (await state.db.from("youcan_connections").select("*").eq("id", "c1").single()).data;
    stored.last_error = "Webhooks YouCan non enregistrés";
    current = { db: state.db, workspaceId: "ws-A" };
    const body = await (await status.GET(req("/api/youcan"))).json();
    expect(body.connection.last_error).toBe("Webhooks YouCan non enregistrés");
  });

  it("DELETE désabonne chaque webhook et efface les jetons", async () => {
    current = { db: state.db, workspaceId: "ws-A" };
    const res = await status.DELETE(req("/api/youcan", "DELETE"));
    expect(await res.json()).toEqual({ ok: true });
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.filter((u) => u.includes("/resthooks/unsubscribe/"))).toHaveLength(2);
    const row = state.db && (await state.db.from("youcan_connections").select("*").eq("id", "c1").maybeSingle()).data;
    expect(row).toMatchObject({
      status: "disconnected",
      access_token_enc: null,
      refresh_token_enc: null,
      hook_ids: [],
    });
  });
});
