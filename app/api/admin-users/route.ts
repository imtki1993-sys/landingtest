import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
export async function GET(req: Request) {
  try {
    const { s, isPlatformAdmin } = await authContext(req);
    if (!isPlatformAdmin) return NextResponse.json({ error: "Accès administrateur requis" }, { status: 403 });
    const { data, error } = await s
      .from("users")
      .select("id,email,full_name,approval_status,is_platform_admin,created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ users: data || [] });
  } catch (e: any) {
    reportError(e, "api/admin-users");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
export async function PATCH(req: Request) {
  try {
    const { s, isPlatformAdmin, user } = await authContext(req);
    if (!isPlatformAdmin) return NextResponse.json({ error: "Accès administrateur requis" }, { status: 403 });
    const b = await req.json();
    if (!b.user_id || !["approved", "rejected", "pending"].includes(b.status))
      return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
    if (b.user_id === user.id && b.status !== "approved")
      return NextResponse.json({ error: "Tu ne peux pas bloquer ton propre compte administrateur" }, { status: 400 });
    const { error } = await s.from("users").update({ approval_status: b.status }).eq("id", b.user_id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    reportError(e, "api/admin-users");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
