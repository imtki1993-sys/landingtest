import { decryptIntegrationSecret, encryptIntegrationSecret } from "../integration-secrets";

const AUTHORIZE_URL = "https://seller-area.youcan.shop/admin/oauth/authorize";
const TOKEN_URL = "https://api.youcan.shop/oauth/token";
const API_BASE = "https://api.youcan.shop";
const SCOPES = ["read-orders", "read-rest-hooks", "edit-rest-hooks", "delete-rest-hooks"];
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export type YouCanConnectionRow = {
  id: string;
  workspace_id: string;
  store_id: string | null;
  store_slug: string | null;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expires_at: string | null;
  scopes: string[] | null;
  hook_ids: string[];
  status: "connected" | "importing" | "needs_reconnect" | "disconnected";
  backfill_since: string | null;
  backfill_page: number;
  last_synced_at: string | null;
  last_error: string | null;
  imported_count: number;
  skipped_count: number;
  created_at: string;
  updated_at: string;
};

export type TokenSet = { accessToken: string; refreshToken: string | null; expiresAt: string | null };

class YouCanHttpError extends Error {
  status: number;
  constructor(status: number, path: string) {
    super(`youcan_http_${status} ${path}`);
    this.status = status;
  }
}

function credentials() {
  const clientId = process.env.YOUCAN_CLIENT_ID;
  const clientSecret = process.env.YOUCAN_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("youcan_not_configured");
  return { clientId, clientSecret };
}

export function youcanRedirectUri() {
  return process.env.YOUCAN_REDIRECT_URI || "https://landpro.online/api/youcan/callback";
}

export function youcanWebhookUrl(connectionId: string) {
  return `${new URL(youcanRedirectUri()).origin}/api/youcan/webhook/${connectionId}`;
}

export function authorizeUrl(state: string) {
  const { clientId } = credentials();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: youcanRedirectUri(),
    response_type: "code",
    state,
  });
  for (const scope of SCOPES) params.append("scope[]", scope);
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

async function tokenRequest(fields: Record<string, string>): Promise<TokenSet> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(fields).toString(),
  });
  if (!res.ok) throw new YouCanHttpError(res.status, "/oauth/token");
  const body: any = await res.json().catch(() => ({}));
  if (!body?.access_token) throw new Error("youcan_token_invalid_response");
  // Sans durée valide, l'expiration reste inconnue (null) : on se fie au renouvellement sur 401.
  const expiresIn = Number(body.expires_in);
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null,
  };
}

export function exchangeCode(code: string) {
  const { clientId, clientSecret } = credentials();
  return tokenRequest({
    grant_type: "authorization_code",
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: youcanRedirectUri(),
    code,
  });
}

export function refreshTokens(refreshToken: string) {
  const { clientId, clientSecret } = credentials();
  return tokenRequest({
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  });
}

async function update(s: any, conn: YouCanConnectionRow, patch: Record<string, any>) {
  const { error } = await s
    .from("youcan_connections")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", conn.id)
    .eq("workspace_id", conn.workspace_id);
  if (error) throw error;
}

// Un autre processus a-t-il déjà renouvelé ce jeton ? Si oui, on reprend ses jetons.
async function adoptRotatedTokens(s: any, conn: YouCanConnectionRow): Promise<boolean> {
  const { data, error } = await s
    .from("youcan_connections")
    .select("access_token_enc,refresh_token_enc,token_expires_at,status")
    .eq("id", conn.id)
    .eq("workspace_id", conn.workspace_id)
    .maybeSingle();
  if (error || !data?.refresh_token_enc || data.refresh_token_enc === conn.refresh_token_enc) return false;
  conn.access_token_enc = data.access_token_enc;
  conn.refresh_token_enc = data.refresh_token_enc;
  conn.token_expires_at = data.token_expires_at;
  if (data.status) conn.status = data.status;
  return true;
}

// Renouvelle le jeton, le sauvegarde (base + objet conn) ; échec => reconnexion requise.
export async function refreshConnection(s: any, conn: YouCanConnectionRow) {
  let tokens: TokenSet;
  try {
    const refresh = decryptIntegrationSecret(conn.refresh_token_enc);
    if (!refresh) throw new YouCanHttpError(400, "/oauth/token");
    tokens = await refreshTokens(refresh);
  } catch (err: any) {
    const status = err instanceof YouCanHttpError ? err.status : 0;
    const rejected = status >= 400 && status < 500 && status !== 408 && status !== 429;
    // Erreur transitoire (réseau / 5xx / 408 / 429) : ne pas déconnecter la boutique.
    if (!rejected && err?.message !== "youcan_token_invalid_response") throw err;
    if (rejected && (await adoptRotatedTokens(s, conn))) return;
    await update(s, conn, {
      status: "needs_reconnect",
      last_error: String(err?.message || "refresh_failed").slice(0, 300),
    });
    conn.status = "needs_reconnect";
    throw new Error("youcan_reconnect_required");
  }
  const access = encryptIntegrationSecret(tokens.accessToken);
  const refreshEnc = tokens.refreshToken ? encryptIntegrationSecret(tokens.refreshToken) : conn.refresh_token_enc;
  const reconnected = conn.status === "needs_reconnect";
  await update(s, conn, {
    access_token_enc: access,
    refresh_token_enc: refreshEnc,
    token_expires_at: tokens.expiresAt,
    ...(reconnected ? { status: "connected" } : {}),
  });
  conn.access_token_enc = access;
  conn.refresh_token_enc = refreshEnc;
  conn.token_expires_at = tokens.expiresAt;
  if (reconnected) conn.status = "connected";
}

export async function youcanApi(s: any, conn: YouCanConnectionRow, path: string, init: RequestInit = {}): Promise<any> {
  // Expiration inconnue : pas de renouvellement préventif, le 401 s'en charge.
  const expires = conn.token_expires_at ? new Date(conn.token_expires_at).getTime() : NaN;
  const expiringSoon = Number.isFinite(expires) && expires - Date.now() < REFRESH_MARGIN_MS;
  if (!conn.access_token_enc || expiringSoon) await refreshConnection(s, conn);

  const send = () =>
    fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        Authorization: `Bearer ${decryptIntegrationSecret(conn.access_token_enc)}`,
        Accept: "application/json",
      },
    });

  let res = await send();
  if (res.status === 401) {
    await refreshConnection(s, conn);
    res = await send();
  }
  if (!res.ok) throw new YouCanHttpError(res.status, path.split("?")[0]);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function listOrders(s: any, conn: YouCanConnectionRow, page: number) {
  const body = await youcanApi(
    s,
    conn,
    `/orders?include=customer,variants,shipping&sort_field=created_at&sort_order=desc&limit=50&page=${page}`,
  );
  return { orders: (body?.data ?? []) as any[], totalPages: Number(body?.meta?.pagination?.total_pages ?? 1) };
}

export async function getOrder(s: any, conn: YouCanConnectionRow, id: string) {
  const body = await youcanApi(s, conn, `/orders/${encodeURIComponent(id)}?include=customer,variants,shipping`);
  return body && typeof body.data === "object" && body.data !== null && !Array.isArray(body.data) ? body.data : body;
}

export async function subscribe(s: any, conn: YouCanConnectionRow, event: string): Promise<string> {
  const body = await youcanApi(s, conn, "/resthooks/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, target_url: youcanWebhookUrl(conn.id) }),
  });
  if (!body?.id) throw new Error("youcan_subscribe_invalid_response");
  return String(body.id);
}

export async function unsubscribe(s: any, conn: YouCanConnectionRow, hookId: string): Promise<void> {
  try {
    await youcanApi(s, conn, `/resthooks/unsubscribe/${encodeURIComponent(hookId)}`, { method: "POST" });
  } catch (err) {
    if (err instanceof YouCanHttpError && err.status === 404) return;
    throw err;
  }
}
