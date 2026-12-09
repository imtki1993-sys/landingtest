import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
import { normalizeProductOptions, normalizeProductVariants } from "@landpro/shared/product-variants";
function slugify(v: string) {
  return (
    v
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70) || "produit"
  );
}
export async function GET(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req),
      url = new URL(req.url),
      requested = Number(url.searchParams.get("limit") || 50),
      limit = Math.min(100, Math.max(1, Number.isFinite(requested) ? requested : 50)),
      cursor = url.searchParams.get("cursor"),
      summary = url.searchParams.get("summary") === "1";
    let q = s
      .from("products")
      .select(
        summary
          ? "id,name,price,currency,image_urls,created_at"
          : "id,name,slug,price,compare_at_price,cost_price,currency,is_active,description,specifications,image_urls,created_at",
      )
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(limit + 1);
    if (cursor) q = q.lt("created_at", cursor);
    const { data: products, error } = await q;
    if (error) throw error;
    const fetched = products || [],
      hasMore = fetched.length > limit,
      base = hasMore ? fetched.slice(0, limit) : fetched;
    if (summary) {
      const rows = base.map((p: any) => ({
        ...p,
        images: Array.isArray(p.image_urls) ? p.image_urls : [],
        image: Array.isArray(p.image_urls) ? p.image_urls[0] || null : null,
      }));
      return NextResponse.json({
        products: rows,
        pagination: { limit, hasMore, nextCursor: hasMore ? base[base.length - 1]?.created_at || null : null },
      });
    }
    const ids = base.map((p: any) => p.id);
    let pageRows: any[] = [];
    let orderRows: any[] = [];
    if (ids.length) {
      const [pq, oq] = await Promise.all([
        s
          .from("landing_pages")
          .select("product_id")
          .eq("workspace_id", workspaceId)
          .in("product_id", ids)
          .is("archived_at", null),
        s.from("orders").select("product_id").eq("workspace_id", workspaceId).in("product_id", ids),
      ]);
      pageRows = pq.data || [];
      orderRows = oq.data || [];
    }
    const pc = new Map<string, number>(),
      oc = new Map<string, number>();
    for (const x of pageRows) pc.set(x.product_id, (pc.get(x.product_id) || 0) + 1);
    for (const x of orderRows) oc.set(x.product_id, (oc.get(x.product_id) || 0) + 1);
    const rows = base.map((p: any) => ({
      ...p,
      pages: pc.get(p.id) || 0,
      orders: oc.get(p.id) || 0,
      stock: p.specifications?.stock ?? null,
      images: Array.isArray(p.image_urls) ? p.image_urls : [],
      image: Array.isArray(p.image_urls) ? p.image_urls[0] || null : null,
    }));
    return NextResponse.json({
      products: rows,
      pagination: { limit, hasMore, nextCursor: hasMore ? base[base.length - 1]?.created_at || null : null },
    });
  } catch (e: any) {
    reportError(e, "api/products");
    return NextResponse.json({ error: publicMessage(e), products: [] }, { status: 500 });
  }
}
export async function POST(req: Request) {
  try {
    const b = await req.json(),
      { s, workspaceId } = await authContext(req);
    if (!b.name || b.price == null) return NextResponse.json({ error: "Nom et prix requis" }, { status: 400 });
    const cleanList = (v: any) =>
      Array.isArray(v)
        ? v
            .map((x: any) => String(x).trim())
            .filter(Boolean)
            .slice(0, 50)
        : typeof v === "string"
          ? v
              .split(",")
              .map((x: string) => x.trim())
              .filter(Boolean)
              .slice(0, 50)
          : [];
    const specifications = {
      ...(b.specifications || {}),
      stock: b.stock === "" || b.stock == null ? null : Number(b.stock),
      category: typeof b.category === "string" ? b.category.trim().slice(0, 80) : b.specifications?.category || "",
      colors: cleanList(b.colors ?? b.specifications?.colors),
      sizes: cleanList(b.sizes ?? b.specifications?.sizes),
      options: normalizeProductOptions(b.options ?? b.specifications?.options),
      variants: [] as any[],
    };
    specifications.variants = normalizeProductVariants(
      b.variants ?? b.specifications?.variants,
      specifications.options,
    );
    const { data, error } = await s
      .from("products")
      .insert({
        workspace_id: workspaceId,
        name: b.name.trim(),
        slug: slugify(b.name) + "-" + Date.now().toString().slice(-5),
        description: b.description || null,
        price: Number(b.price),
        compare_at_price: b.compare_at_price ? Number(b.compare_at_price) : null,
        cost_price: b.cost_price ? Number(b.cost_price) : null,
        currency: "MAD",
        specifications,
        image_urls: Array.isArray(b.image_urls) ? b.image_urls : [],
        is_active: true,
      })
      .select()
      .single();
    if (error) throw error;
    return NextResponse.json({ product: data }, { status: 201 });
  } catch (e: any) {
    reportError(e, "api/products");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
