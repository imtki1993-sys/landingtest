import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { withLandingInvalidation } from "../../../lib/landing-cache";
import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
export async function GET(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req);
    const { data: w, error } = await s
      .from("workspaces")
      .select("id,name,default_country,default_currency,default_locale,timezone,settings")
      .eq("id", workspaceId)
      .single();
    if (error) throw error;
    const { data: p } = await s
      .from("pixels")
      .select("id,pixel_id,is_enabled,events")
      .eq("workspace_id", w.id)
      .is("landing_page_id", null)
      .eq("provider", "META")
      .maybeSingle();
    return NextResponse.json({ workspace: w, pixel: p });
  } catch (e: any) {
    reportError(e, "api/settings");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
async function PATCHHandler(req: Request) {
  try {
    const b = await req.json(),
      { s, workspaceId } = await authContext(req);
    const { data: w, error } = await s.from("workspaces").select("id,settings").eq("id", workspaceId).single();
    if (error) throw error;
    const settings = {
      ...(w.settings || {}),
      whatsapp_phone: String(b.whatsapp_phone || "").replace(/[^0-9+]/g, ""),
      contact_email: String(b.contact_email || "")
        .trim()
        .toLowerCase(),
    };
    const { error: we } = await s
      .from("workspaces")
      .update({
        name: b.name || "LandPro",
        default_country: "MA",
        default_currency: "MAD",
        default_locale: b.locale || "ar-MA",
        timezone: b.timezone || "Africa/Casablanca",
        settings,
      })
      .eq("id", w.id);
    if (we) throw we;
    const pixelId = String(b.pixel_id || "").trim();
    const { data: old } = await s
      .from("pixels")
      .select("id")
      .eq("workspace_id", w.id)
      .is("landing_page_id", null)
      .eq("provider", "META")
      .maybeSingle();
    if (old?.id) {
      const { error } = await s
        .from("pixels")
        .update({ pixel_id: pixelId || "disabled", is_enabled: !!pixelId })
        .eq("id", old.id)
        .eq("workspace_id", w.id);
      if (error) throw error;
    } else if (pixelId) {
      const { error } = await s.from("pixels").insert({
        workspace_id: w.id,
        provider: "META",
        pixel_id: pixelId,
        is_enabled: true,
        events: { PageView: true, Lead: true, Purchase: true },
      });
      if (error) throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    reportError(e, "api/settings");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
export const PATCH = withLandingInvalidation(PATCHHandler);
