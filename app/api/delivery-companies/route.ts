import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
export async function GET(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req);
    const { data, error } = await s
      .from("delivery_companies")
      .select("id,name,code,is_active,settings")
      .eq("workspace_id", workspaceId)
      .eq("is_active", true)
      .order("name");
    if (error) throw error;
    return NextResponse.json({
      companies: (data || []).map((x: any) => ({
        id: x.id,
        name: x.name,
        code: x.code,
        is_active: x.is_active,
        configured: !!x.settings?.api_connected,
      })),
    });
  } catch (e: any) {
    reportError(e, "api/delivery-companies");
    return NextResponse.json({ error: publicMessage(e), companies: [] }, { status: 500 });
  }
}
export async function POST(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req),
      b = await req.json(),
      name = String(b.name || "").trim();
    if (name.length < 2) return NextResponse.json({ error: "Nom transporteur invalide" }, { status: 400 });
    const code = String(b.code || name)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 40);
    const { data: existing } = await s
      .from("delivery_companies")
      .select("id,name,code,is_active")
      .eq("workspace_id", workspaceId)
      .eq("code", code)
      .maybeSingle();
    if (existing) return NextResponse.json(existing);
    const { data, error } = await s
      .from("delivery_companies")
      .insert({
        workspace_id: workspaceId,
        name: name.slice(0, 120),
        code,
        country: "MA",
        is_active: true,
        settings: { mode: "manual", api_connected: false },
      })
      .select("id,name,code,is_active")
      .single();
    if (error) throw error;
    return NextResponse.json(data, { status: 201 });
  } catch (e: any) {
    reportError(e, "api/delivery-companies");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
