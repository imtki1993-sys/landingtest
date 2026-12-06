import { publicMessage } from "../../../../lib/public-error";
import { reportError } from "../../../../lib/monitoring";
import { withLandingInvalidation } from "../../../../lib/landing-cache";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { adminDb, authContext } from "../../../../lib/server-auth";

/** Recopie le contenu publié (seo.ai_content, images, pixel) dans la version publiée de la page. */
async function syncPublishedVersion(landingPageId: string, workspaceId: string, liveSeo: any) {
  const db = adminDb();
  const { data: lp, error } = await db
    .from("landing_pages")
    .select("published_version_id")
    .eq("id", landingPageId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw error;
  if (!lp?.published_version_id) return;
  // tenant-ok: version liée à une landing déjà lue pour ce compte
  const { data: v, error: ve } = await db
    .from("landing_page_versions")
    .select("config")
    .eq("id", lp.published_version_id)
    .eq("landing_page_id", landingPageId)
    .maybeSingle();
  if (ve) throw ve;
  if (!v) return;
  const config: any = v.config && typeof v.config === "object" ? v.config : {};
  const seo: any = { ...(config.seo || {}), ai_content: liveSeo.ai_content };
  if (Array.isArray(liveSeo.images)) seo.images = liveSeo.images;
  if (liveSeo.meta_pixel_id !== undefined) seo.meta_pixel_id = liveSeo.meta_pixel_id;
  // tenant-ok: version liée à une landing déjà lue pour ce compte
  const { error: ue } = await db
    .from("landing_page_versions")
    .update({ config: { ...config, seo } })
    .eq("id", lp.published_version_id)
    .eq("landing_page_id", landingPageId);
  if (ue) throw ue;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params,
      { s, workspaceId } = await authContext(req);
    const { data, error } = await s
      .from("landing_pages")
      .select(
        "id,name,slug,status,locale,created_at,published_at,seo,product_id,products(price,compare_at_price,description,image_urls)",
      )
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Page introuvable" }, { status: 404 });
    const seo: any = data.seo || {},
      ai: any = seo.ai_content || {},
      product: any = Array.isArray((data as any).products) ? (data as any).products[0] : (data as any).products;
    const seoImages = Array.isArray(seo.images) ? seo.images.filter((x: any) => typeof x === "string" && x.trim()) : [];
    const productImages = Array.isArray(product?.image_urls)
      ? product.image_urls.filter((x: any) => typeof x === "string" && x.trim())
      : [];
    return NextResponse.json({
      page: {
        ...data,
        content: ai,
        images: seoImages.length ? seoImages : productImages,
        price: product?.price ?? 0,
        oldPrice: product?.compare_at_price ?? null,
        metaPixelId: seo.meta_pixel_id || "",
      },
    });
  } catch (e: any) {
    reportError(e, "api/pages/[id]");
    return NextResponse.json({ error: publicMessage(e) }, { status: e.message === "Non autorisé" ? 401 : 500 });
  }
}

async function PATCHHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params,
      b = await req.json(),
      { s, workspaceId } = await authContext(req);
    const { data: current, error: ce } = await s
      .from("landing_pages")
      .select("id,slug,seo,product_id")
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .maybeSingle();
    if (ce) throw ce;
    if (!current) return NextResponse.json({ error: "Page introuvable" }, { status: 404 });

    if (b.status === "PUBLISHED") {
      // Publication is always built atomically from the exact builder payload sent by the editor.
      // Never publish a previously saved snapshot/version by reference.
      if (!b.content || typeof b.content !== "object")
        return NextResponse.json({ error: "Contenu du builder requis pour publier" }, { status: 400 });
      const changes: any = {};
      for (const key of ["name", "content", "price", "oldPrice", "metaPixelId", "images"])
        if (Object.prototype.hasOwnProperty.call(b, key)) changes[key] = b[key];
      if (Array.isArray(changes.images))
        changes.images = changes.images
          .filter((x: any) => typeof x === "string" && /^https?:\/\//.test(x))
          .slice(0, 10);
      const { data, error } = await s.rpc("publish_landing_page_update", {
        p_workspace_id: workspaceId,
        p_landing_page_id: id,
        p_changes: changes,
      });
      if (error) throw error;
      // Keep the live landing row in sync with the exact published builder payload. The public renderer still reads the immutable published version first, while this prevents legacy RPCs from dropping newer Builder V3 fields such as quantity_offers.
      const liveSeo = { ...((current.seo as any) || {}), ai_content: b.content };
      if (Array.isArray(changes.images)) liveSeo.images = changes.images;
      if (b.metaPixelId !== undefined)
        liveSeo.meta_pixel_id =
          String(b.metaPixelId || "")
            .replace(/\D/g, "")
            .slice(0, 30) || null;
      const { error: syncError } = await s
        .from("landing_pages")
        .update({ seo: liveSeo })
        .eq("id", id)
        .eq("workspace_id", workspaceId);
      if (syncError) throw syncError;
      // La page publique lit d'abord la version publiée (lib/public-landing.ts) : elle doit contenir
      // exactement le contenu envoyé par l'éditeur (offres par quantité, mode de commande…),
      // même si la fonction SQL de publication n'en garde qu'une partie.
      // En cas d'échec, la publication reste valide ; la vérification de l'éditeur signale l'écart.
      await syncPublishedVersion(id, workspaceId, liveSeo).catch((e) =>
        reportError(e, "api/pages/[id] sync version publiée"),
      );
      revalidateTag("landing:" + current.slug, { expire: 0 });
      return NextResponse.json(data);
    }

    const patch: any = {};
    if (b.status !== undefined) {
      patch.status = "DRAFT";
      patch.published_at = null;
    }
    if (typeof b.name === "string" && b.name.trim()) patch.name = b.name.trim().slice(0, 200);
    if (b.content && typeof b.content === "object")
      patch.seo = {
        ...((current.seo as any) || {}),
        ai_content: { ...(((current.seo as any) || {}).ai_content || {}), ...b.content },
      };
    if (b.price !== undefined || b.oldPrice !== undefined) {
      const pp: any = {};
      if (b.price !== undefined) pp.price = Math.max(0, Number(b.price || 0));
      if (b.oldPrice !== undefined)
        pp.compare_at_price = b.oldPrice === "" || b.oldPrice === null ? null : Math.max(0, Number(b.oldPrice));
      const { error } = await s
        .from("products")
        .update(pp)
        .eq("id", current.product_id)
        .eq("workspace_id", workspaceId);
      if (error) throw error;
    }
    if (b.metaPixelId !== undefined) {
      const pixel = String(b.metaPixelId || "")
        .replace(/\D/g, "")
        .slice(0, 30);
      patch.seo = { ...(patch.seo || (current.seo as any) || {}), meta_pixel_id: pixel || null };
    }
    if (Array.isArray(b.images)) {
      const imgs = b.images.filter((x: any) => typeof x === "string" && /^https?:\/\//.test(x)).slice(0, 10);
      patch.seo = { ...(patch.seo || (current.seo as any) || {}), images: imgs };
    }
    const { data, error } = await s
      .from("landing_pages")
      .update(patch)
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .select("id,name,slug,status,published_at,seo")
      .single();
    if (error) throw error;
    if (
      data?.slug &&
      (b.status !== undefined ||
        b.content !== undefined ||
        b.price !== undefined ||
        b.oldPrice !== undefined ||
        b.metaPixelId !== undefined ||
        b.images !== undefined)
    )
      revalidateTag("landing:" + data.slug, { expire: 0 });
    return NextResponse.json(data);
  } catch (e: any) {
    reportError(e, "api/pages/[id]");
    return NextResponse.json({ error: publicMessage(e) }, { status: e.message === "Non autorisé" ? 401 : 500 });
  }
}

async function DELETEHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params,
      { s, workspaceId } = await authContext(req);
    const { data, error } = await s
      .from("landing_pages")
      .update({ archived_at: new Date().toISOString(), status: "DRAFT", published_at: null })
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .select("id,slug")
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Page introuvable" }, { status: 404 });
    revalidateTag("landing:" + data.slug, { expire: 0 });
    return NextResponse.json({ ok: true, archived: true });
  } catch (e: any) {
    reportError(e, "api/pages/[id]");
    return NextResponse.json({ error: publicMessage(e) }, { status: e.message === "Non autorisé" ? 401 : 500 });
  }
}

export const PATCH = withLandingInvalidation(PATCHHandler);
export const DELETE = withLandingInvalidation(DELETEHandler);
