import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
export async function GET(req: Request) {
  try {
    const u = process.env.NEXT_PUBLIC_SUPABASE_URL,
      k = process.env.SUPABASE_SECRET_KEY;
    if (!u || !k) throw new Error("Supabase env missing");
    const host = new URL(req.url).searchParams.get("hostname")?.split(":")[0].toLowerCase();
    if (!host) return NextResponse.json({ slug: null });
    const s = createClient(u, k, { auth: { persistSession: false } }),
      // tenant-ok: résolution publique d'un domaine
      { data } = await s
        .from("domains")
        .select("landing_pages(slug,status,archived_at)")
        .eq("hostname", host)
        .maybeSingle();
    const lp: any = data?.landing_pages;
    return NextResponse.json(
      { slug: lp && !lp.archived_at && lp.status === "PUBLISHED" ? lp.slug : null },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } },
    );
  } catch {
    return NextResponse.json({ slug: null });
  }
}
