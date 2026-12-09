import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./helpers/fake-db";
import { decryptIntegrationSecret, encryptIntegrationSecret } from "@landpro/core/integration-secrets";
import {
  authorizeUrl,
  exchangeCode,
  getOrder,
  listOrders,
  refreshConnection,
  refreshTokens,
  subscribe,
  unsubscribe,
  youcanApi,
  youcanWebhookUrl,
  type YouCanConnectionRow,
} from "@landpro/core/youcan/client";

const json = (body: any, status = 200) => new Response(JSON.stringify(body), { status });

function setup(over: Partial<YouCanConnectionRow> = {}) {
  const conn: YouCanConnectionRow = {
    id: "c1",
    workspace_id: "w1",
    store_id: "s1",
    store_slug: "shop",
    access_token_enc: encryptIntegrationSecret("old-access"),
    refresh_token_enc: encryptIntegrationSecret("old-refresh"),
    token_expires_at: new Date(Date.now() + 10 * 86400_000).toISOString(),
    scopes: [],
    hook_ids: [],
    status: "connected",
    backfill_since: null,
    backfill_page: 0,
    last_synced_at: null,
    last_error: null,
    imported_count: 0,
    skipped_count: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
  const { db, log } = fakeDb({ youcan_connections: [{ ...conn }] });
  return { conn, db, log };
}

beforeEach(() => {
  vi.stubEnv("INTEGRATION_ENCRYPTION_KEY", "test-key");
  vi.stubEnv("YOUCAN_CLIENT_ID", "cid");
  vi.stubEnv("YOUCAN_CLIENT_SECRET", "csecret");
  vi.stubEnv("YOUCAN_REDIRECT_URI", "https://landpro.online/api/youcan/callback");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("authorizeUrl", () => {
  it("contains scopes, redirect and state", () => {
    const u = new URL(authorizeUrl("st8"));
    expect(u.origin + u.pathname).toBe("https://seller-area.youcan.shop/admin/oauth/authorize");
    expect(u.searchParams.get("client_id")).toBe("cid");
    expect(u.searchParams.get("response_type")).toBe("code");
    expect(u.searchParams.get("state")).toBe("st8");
    expect(u.searchParams.get("redirect_uri")).toBe("https://landpro.online/api/youcan/callback");
    expect(u.searchParams.getAll("scope[]")).toEqual([
      "read-orders",
      "read-rest-hooks",
      "edit-rest-hooks",
      "delete-rest-hooks",
    ]);
    expect(authorizeUrl("x")).toContain(encodeURIComponent("https://landpro.online/api/youcan/callback"));
  });
  it("throws when not configured", () => {
    vi.stubEnv("YOUCAN_CLIENT_SECRET", "");
    expect(() => authorizeUrl("x")).toThrow("youcan_not_configured");
  });
  it("builds the webhook url", () => {
    expect(youcanWebhookUrl("abc")).toBe("https://landpro.online/api/youcan/webhook/abc");
  });
});

describe("tokens", () => {
  it("exchangeCode posts the authorization_code form", async () => {
    const f = vi.fn(async () =>
      json({ token_type: "Bearer", expires_in: 1000, access_token: "a", refresh_token: "r" }),
    );
    vi.stubGlobal("fetch", f);
    const t = await exchangeCode("the-code");
    const [url, init] = f.mock.calls[0] as any;
    expect(url).toBe("https://api.youcan.shop/oauth/token");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    const body = new URLSearchParams(init.body);
    expect(Object.fromEntries(body)).toEqual({
      grant_type: "authorization_code",
      client_id: "cid",
      client_secret: "csecret",
      redirect_uri: "https://landpro.online/api/youcan/callback",
      code: "the-code",
    });
    expect(t.accessToken).toBe("a");
    expect(t.refreshToken).toBe("r");
    expect(new Date(t.expiresAt).getTime()).toBeGreaterThan(Date.now() + 900_000);
  });
  it("refreshTokens allows a missing refresh_token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ expires_in: 10, access_token: "a2" })),
    );
    expect((await refreshTokens("r")).refreshToken).toBeNull();
  });
  it("stores no expiry when expires_in is missing or not positive", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ access_token: "a" })),
    );
    expect((await refreshTokens("r")).expiresAt).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ access_token: "a", expires_in: 0 })),
    );
    expect((await exchangeCode("c")).expiresAt).toBeNull();
  });
  it("throws on non-2xx with the status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 400)),
    );
    await expect(exchangeCode("c")).rejects.toThrow(/400/);
  });
});

describe("youcanApi", () => {
  it("refreshes once on 401, retries and saves tokens", async () => {
    const { conn, db, log } = setup();
    const f = vi.fn(async (url: string, init: any) => {
      if (url.endsWith("/oauth/token"))
        return json({ expires_in: 1000, access_token: "new-access", refresh_token: "new-refresh" });
      return init.headers.Authorization === "Bearer new-access" ? json({ ok: 1 }) : json({}, 401);
    });
    vi.stubGlobal("fetch", f);
    const res = await youcanApi(db, conn, "/orders");
    expect(res).toEqual({ ok: 1 });
    const calls = f.mock.calls as any[];
    expect(calls.map((c) => c[0])).toEqual([
      "https://api.youcan.shop/orders",
      "https://api.youcan.shop/oauth/token",
      "https://api.youcan.shop/orders",
    ]);
    expect(new URLSearchParams(calls[1][1].body).get("grant_type")).toBe("refresh_token");
    expect(new URLSearchParams(calls[1][1].body).get("refresh_token")).toBe("old-refresh");
    const upd = log.find((l) => l.op === "update")!;
    expect(upd.filters).toEqual({ id: "c1", workspace_id: "w1" });
    expect(decryptIntegrationSecret(conn.access_token_enc)).toBe("new-access");
    expect(decryptIntegrationSecret(conn.refresh_token_enc)).toBe("new-refresh");
    const stored = (await db.from("youcan_connections").select("*").eq("id", "c1").single()).data;
    expect(decryptIntegrationSecret(stored.access_token_enc)).toBe("new-access");
    expect(stored.updated_at).not.toBe("2026-01-01T00:00:00Z");
  });
  it("does not refresh first when the expiry is unknown or more than 5 minutes away", async () => {
    for (const token_expires_at of [null, new Date(Date.now() + 3600_000).toISOString()]) {
      const { conn, db } = setup({ token_expires_at });
      const f = vi.fn(async () => json({ ok: 1 }));
      vi.stubGlobal("fetch", f);
      await youcanApi(db, conn, "/orders");
      expect((f.mock.calls as any[]).map((c) => c[0])).toEqual(["https://api.youcan.shop/orders"]);
    }
  });
  it("refreshes first when expiring within 5 minutes and keeps old refresh token if omitted", async () => {
    const { conn, db } = setup({ token_expires_at: new Date(Date.now() + 120_000).toISOString() });
    const f = vi.fn(async (url: string) =>
      url.endsWith("/oauth/token") ? json({ expires_in: 1000, access_token: "fresh" }) : json({ ok: 1 }),
    );
    vi.stubGlobal("fetch", f);
    await youcanApi(db, conn, "/orders");
    expect((f.mock.calls as any[]).map((c) => c[0])).toEqual([
      "https://api.youcan.shop/oauth/token",
      "https://api.youcan.shop/orders",
    ]);
    expect(decryptIntegrationSecret(conn.refresh_token_enc)).toBe("old-refresh");
  });
  it("marks needs_reconnect when refresh fails", async () => {
    const { conn, db } = setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.endsWith("/oauth/token") ? json({}, 400) : json({}, 401))),
    );
    await expect(youcanApi(db, conn, "/orders")).rejects.toThrow("youcan_reconnect_required");
    const row = (await db.from("youcan_connections").select("*").eq("id", "c1").single()).data;
    expect(row.status).toBe("needs_reconnect");
    expect(row.last_error).toBeTruthy();
  });
  it("throws with status on other errors", async () => {
    const { conn, db } = setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 500)),
    );
    await expect(youcanApi(db, conn, "/orders")).rejects.toThrow(/500/);
  });
});

describe("refreshConnection", () => {
  it("adopts tokens rotated by another process instead of marking needs_reconnect", async () => {
    const { conn, db, log } = setup();
    const rotatedAccess = encryptIntegrationSecret("other-access");
    const rotatedRefresh = encryptIntegrationSecret("other-refresh");
    const later = new Date(Date.now() + 5 * 86400_000).toISOString();
    Object.assign((await db.from("youcan_connections").select("*").eq("id", "c1").single()).data, {
      access_token_enc: rotatedAccess,
      refresh_token_enc: rotatedRefresh,
      token_expires_at: later,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 400)),
    );
    const before = log.length;
    await expect(refreshConnection(db, conn)).resolves.toBeUndefined();
    const reread = log.slice(before).find((l) => l.op === "select")!;
    expect(reread.filters).toEqual({ id: "c1", workspace_id: "w1" });
    expect(conn.access_token_enc).toBe(rotatedAccess);
    expect(conn.refresh_token_enc).toBe(rotatedRefresh);
    expect(conn.token_expires_at).toBe(later);
    expect(conn.status).toBe("connected");
    const row = (await db.from("youcan_connections").select("*").eq("id", "c1").single()).data;
    expect(row.status).toBe("connected");
    expect(log.some((l) => l.op === "update")).toBe(false);
  });
  it("sets a needs_reconnect connection back to connected after a successful refresh", async () => {
    const { conn, db } = setup({ status: "needs_reconnect" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ expires_in: 1000, access_token: "a2" })),
    );
    await refreshConnection(db, conn);
    const row = (await db.from("youcan_connections").select("*").eq("id", "c1").single()).data;
    expect(row.status).toBe("connected");
    expect(conn.status).toBe("connected");
  });
  it("treats 408 and 429 as transient", async () => {
    for (const code of [408, 429]) {
      const { conn, db } = setup();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => json({}, code)),
      );
      await expect(refreshConnection(db, conn)).rejects.toThrow(String(code));
      const row = (await db.from("youcan_connections").select("*").eq("id", "c1").single()).data;
      expect(row.status).toBe("connected");
      expect(conn.status).toBe("connected");
    }
  });
  it("saves refreshed tokens encrypted, filtered by id and workspace", async () => {
    const { conn, db, log } = setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ expires_in: 1000, access_token: "a2", refresh_token: "r2" })),
    );
    await refreshConnection(db, conn);
    const upd = log.find((l) => l.op === "update")!;
    expect(upd.filters).toEqual({ id: "c1", workspace_id: "w1" });
    const stored = (await db.from("youcan_connections").select("*").eq("id", "c1").single()).data;
    expect(decryptIntegrationSecret(stored.access_token_enc)).toBe("a2");
    expect(decryptIntegrationSecret(stored.refresh_token_enc)).toBe("r2");
  });
});

describe("endpoints", () => {
  it("listOrders", async () => {
    const { conn, db } = setup();
    const f = vi.fn(async () => json({ data: [{ id: "1" }], meta: { pagination: { total_pages: 3 } } }));
    vi.stubGlobal("fetch", f);
    expect(await listOrders(db, conn, 2)).toEqual({ orders: [{ id: "1" }], totalPages: 3 });
    expect((f.mock.calls[0] as any)[0]).toBe(
      "https://api.youcan.shop/orders?include=customer,variants,shipping&sort_field=created_at&sort_order=desc&limit=50&page=2",
    );
  });
  it("getOrder unwraps data", async () => {
    const { conn, db } = setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ data: { id: "9" } })),
    );
    expect(await getOrder(db, conn, "9")).toEqual({ id: "9" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ id: "9" })),
    );
    expect(await getOrder(db, conn, "9")).toEqual({ id: "9" });
  });
  it("subscribe and unsubscribe", async () => {
    const { conn, db } = setup();
    const f = vi.fn(async () => json({ id: "h1" }));
    vi.stubGlobal("fetch", f);
    expect(await subscribe(db, conn, "order.create")).toBe("h1");
    const [url, init] = f.mock.calls[0] as any;
    expect(url).toBe("https://api.youcan.shop/resthooks/subscribe");
    expect(JSON.parse(init.body)).toEqual({ event: "order.create", target_url: youcanWebhookUrl("c1") });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 404)),
    );
    await expect(unsubscribe(db, conn, "h1")).resolves.toBeUndefined();
  });
});
