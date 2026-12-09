import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
import { reportError } from "@landpro/core/monitoring";
import { publicMessage } from "@landpro/core/public-error";
import { unsubscribe, type YouCanConnectionRow } from "@landpro/core/youcan/client";

export async function GET(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req);
    const { data, error } = await s
      .from("youcan_connections")
      .select("status,store_slug,last_synced_at,last_error,imported_count,skipped_count,created_at")
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (error) throw error;
    const connection = data
      ? {
          status: data.status,
          store_slug: data.store_slug,
          last_synced_at: data.last_synced_at,
          last_error: data.last_error,
          imported_count: data.imported_count,
          skipped_count: data.skipped_count,
          created_at: data.created_at,
        }
      : null;
    return NextResponse.json({ connection });
  } catch (e: any) {
    reportError(e, "api/youcan");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req);
    const { data: conn, error } = await s
      .from("youcan_connections")
      .select("*")
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (error) throw error;
    if (!conn) return NextResponse.json({ ok: true });
    const row = conn as YouCanConnectionRow;
    for (const hookId of row.hook_ids ?? []) {
      try {
        await unsubscribe(s, row, hookId);
      } catch {
        // Un webhook non supprimé ne doit pas bloquer la déconnexion.
      }
    }
    const { error: upErr } = await s
      .from("youcan_connections")
      .update({
        status: "disconnected",
        access_token_enc: null,
        refresh_token_enc: null,
        token_expires_at: null,
        hook_ids: [],
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("workspace_id", workspaceId);
    if (upErr) throw upErr;
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    reportError(e, "api/youcan");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
