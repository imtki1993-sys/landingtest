import { NextResponse } from "next/server";
import { authContext } from "../../../../lib/server-auth";
import { reportError } from "../../../../lib/monitoring";
import { encryptIntegrationSecret } from "../../../../lib/integration-secrets";
import { exchangeCode, subscribe, type YouCanConnectionRow } from "../../../../lib/youcan/client";
import { readState } from "../../../../lib/youcan/security";

const SCOPES = ["read-orders", "read-rest-hooks", "edit-rest-hooks", "delete-rest-hooks"];
const EVENTS = ["order.created", "order.updated"];

export async function GET(req: Request) {
  const go = (path: string) => NextResponse.redirect(new URL(path, req.url), 302);
  let ctx: Awaited<ReturnType<typeof authContext>>;
  try {
    ctx = await authContext(req);
  } catch {
    return go("/login");
  }
  const { s, workspaceId } = ctx;
  try {
    const params = new URL(req.url).searchParams;
    if (params.get("error") === "access_denied") return go("/settings?youcan=denied");
    const code = params.get("code");
    const st = readState(params.get("state") || "");
    if (!code || !st || st.workspaceId !== workspaceId) return go("/settings?youcan=error");

    const tokens = await exchangeCode(code);
    const now = new Date().toISOString();
    const { data: conn, error } = await s
      .from("youcan_connections")
      .upsert(
        {
          workspace_id: workspaceId,
          // Peut être une autre boutique : le webhook réapprend store_id au premier appel.
          store_id: null,
          store_slug: null,
          access_token_enc: encryptIntegrationSecret(tokens.accessToken),
          refresh_token_enc: tokens.refreshToken ? encryptIntegrationSecret(tokens.refreshToken) : null,
          token_expires_at: tokens.expiresAt,
          scopes: SCOPES,
          status: "importing",
          backfill_since: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
          backfill_page: 1,
          last_error: null,
          hook_ids: [],
          updated_at: now,
        },
        { onConflict: "workspace_id" },
      )
      .select("*")
      .single();
    if (error || !conn) throw error || new Error("youcan_connection_not_saved");

    const hookIds: string[] = [];
    let patch: Record<string, any> = {};
    try {
      for (const event of EVENTS) hookIds.push(await subscribe(s, conn as YouCanConnectionRow, event));
    } catch (e) {
      // Connexion conservée : le cron de rattrapage importe quand même les commandes.
      reportError(e, "api/youcan/callback");
      patch.last_error = "Webhooks YouCan non enregistrés";
    }
    const { error: upErr } = await s
      .from("youcan_connections")
      .update({ ...patch, hook_ids: hookIds, updated_at: new Date().toISOString() })
      .eq("id", conn.id)
      .eq("workspace_id", workspaceId);
    if (upErr) throw upErr;
    return go("/settings?youcan=connected");
  } catch (e: any) {
    reportError(e, "api/youcan/callback");
    return go("/settings?youcan=error");
  }
}
