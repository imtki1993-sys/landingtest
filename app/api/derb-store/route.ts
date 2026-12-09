// Boutique Derb Omar publique : page suivante du catalogue (« Voir plus », catégorie, recherche).
import { NextResponse } from "next/server";
import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { adminDb } from "@landpro/core/server-auth";
import { derbCatalog, derbStoreBySlug } from "@landpro/core/derb-store";
import { SOURCING_CATEGORIES } from "@landpro/shared/sourcing-extract";

export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    const s = adminDb();
    const store = await derbStoreBySlug(s, String(q.get("slug") || ""), true);
    if (!store) return NextResponse.json({ error: "Boutique introuvable" }, { status: 404 });
    const category = (SOURCING_CATEGORIES as readonly string[]).includes(q.get("category") || "")
      ? String(q.get("category"))
      : "";
    const r = await derbCatalog(s, store.workspace_id, {
      cursor: q.get("cursor"),
      category,
      q: q.get("q") || "",
    });
    return NextResponse.json(r, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e: any) {
    reportError(e, "api/derb-store");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
