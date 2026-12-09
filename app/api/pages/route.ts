import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { withLandingInvalidation } from "../../../lib/landing-cache";
import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
import OpenAI from "openai";
import { decryptIntegrationSecret } from "@landpro/core/integration-secrets";
import { generateUiUxProMaxDesignSystem } from "../../../lib/uiux-pro-max-engine";
import { landingTemplate } from "../../../lib/landing-template-presets";
export async function GET(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req),
      url = new URL(req.url),
      requested = Number(url.searchParams.get("limit") || 50),
      limit = Math.min(100, Math.max(1, Number.isFinite(requested) ? requested : 50)),
      cursor = url.searchParams.get("cursor");
    let q = s
      .from("landing_pages")
      .select(
        "id,name,slug,status,locale,created_at,published_at,product_id,products(price,compare_at_price,image_urls),domains(hostname,is_primary,verification_status),seo",
      )
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(limit + 1);
    if (cursor) q = q.lt("created_at", cursor);
    const { data, error } = await q;
    if (error) throw error;
    const fetched = data || [],
      hasMore = fetched.length > limit,
      pages = hasMore ? fetched.slice(0, limit) : fetched;
    return NextResponse.json({
      pages,
      pagination: { limit, hasMore, nextCursor: hasMore ? pages[pages.length - 1]?.created_at || null : null },
    });
  } catch (e: any) {
    reportError(e, "api/pages");
    return NextResponse.json(
      { error: publicMessage(e), pages: [] },
      { status: e.message === "Non autorisé" ? 401 : 500 },
    );
  }
}
async function POSTHandler(req: Request) {
  try {
    const { s, workspaceId } = await authContext(req),
      b = await req.json();
    const { data: usage, error: usageError } = await s.rpc("workspace_plan_usage", { p_workspace_id: workspaceId });
    if (usageError) throw usageError;
    const plan = Array.isArray(usage) ? usage[0] : usage;
    if (!plan || !["active", "trialing"].includes(String(plan.subscription_status)))
      return NextResponse.json({ error: "Abonnement inactif. Contacte l’administrateur." }, { status: 403 });
    if (Number(plan.landings_used || 0) >= Number(plan.landing_limit || 0))
      return NextResponse.json(
        { error: `Limite du plan atteinte (${plan.landing_limit} landing pages).` },
        { status: 403 },
      );
    const name = String(b.name || "Nouvelle landing page")
        .trim()
        .slice(0, 120),
      price = Math.max(0, Number(b.price || 149)),
      oldPrice = b.oldPrice ? Number(b.oldPrice) : null,
      slug =
        (name
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 48) || "landing") +
        "-" +
        crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const { data, error } = await s.rpc("create_landing_product_for_workspace", {
      p_workspace_id: workspaceId,
      p_name: name,
      p_slug: slug,
      p_price: price,
      p_old_price: oldPrice,
      p_description: String(b.description || ""),
      p_language: String(b.language || "ar-MA"),
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    const id = row?.landing_page_id || row?.page_id || row?.id;
    let page: any = null;
    if (id) {
      const q = await s
        .from("landing_pages")
        .select("id,name,slug,status,locale,seo")
        .eq("id", id)
        .eq("workspace_id", workspaceId)
        .single();
      page = q.data;
    } else {
      const q = await s
        .from("landing_pages")
        .select("id,name,slug,status,locale,seo")
        .eq("workspace_id", workspaceId)
        .eq("slug", slug)
        .single();
      page = q.data;
    }
    if (!page) return NextResponse.json({ error: "Création impossible" }, { status: 500 });
    const productImages = Array.isArray(b.images)
      ? b.images.filter((x: any) => typeof x === "string" && x.trim()).slice(0, 10)
      : [];
    if (b.generateWithAI === true && productImages.length < 1)
      return NextResponse.json(
        { error: "Minimum 1 photo produit requise pour la génération automatique." },
        { status: 400 },
      );
    const selectedTemplate = landingTemplate(String(b.templateId || "cod-direct"));
    let defaults: any = {
      headline: name,
      subheadline: "",
      description: String(b.description || ""),
      cta: "Commander maintenant",
      delivery: "Paiement à la livraison",
      delivery_price: 0,
      benefits: [],
      features: [],
      how_steps: [],
      trust_points: [],
      faq: [],
      builder_template: selectedTemplate.id,
      builder_pattern: selectedTemplate.pattern,
      landing_template_id: selectedTemplate.id,
      landing_template_family: selectedTemplate.visualFamily || "conversion",
      landing_template_accent: selectedTemplate.accent,
      landing_template_dark: selectedTemplate.dark === true,
      order_form_style: selectedTemplate.formStyle,
      section_order: selectedTemplate.sectionOrder,
      hidden_sections: [],
    };
    if (b.generateWithAI === true) {
      const characteristics = Array.isArray(b.characteristics)
        ? b.characteristics.join("\n")
        : String(b.characteristics || "");
      const ds = generateUiUxProMaxDesignSystem({
        name,
        description: String(b.description || ""),
        characteristics,
        language: String(b.language || "ar-MA"),
      });
      const { data: integration } = await s
        .from("workspace_integrations")
        .select("openai_api_key_enc")
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      const key = decryptIntegrationSecret(integration?.openai_api_key_enc);
      if (!key)
        return NextResponse.json(
          { error: "Configure ta clé Meta Model API dans Paramètres > Intégrations." },
          { status: 503 },
        );
      const client = new OpenAI({ baseURL: "https://api.meta.ai/v1", apiKey: key });
      const designBrief = {
        productType: ds.productType,
        pattern: ds.landing["Pattern Name"],
        sectionOrder: ds.landing["Section Order"],
        style: ds.style["Style Category"],
        secondaryStyles: ds.secondaryStyles.map((x) => x["Style Category"]),
        palette: ds.tokens.colors,
        typography: ds.tokens.fonts,
        effects: ds.tokens.effects,
        antiPatterns: ds.antiPatterns,
        uxRules: ds.uxRules.map((x) => ({
          category: x.Category,
          issue: x.Issue,
          do: x.Do,
          dont: x["Don't"],
          severity: x.Severity,
        })),
      };
      const prompt = `Landing COD Maroc. Produit: ${name}. Description: ${String(b.description || "").slice(0, 4000)}. Caractéristiques: ${characteristics.slice(0, 3000)}. Prix: ${price} MAD. Ancien prix: ${oldPrice ?? "non fourni"}. Langue: ${String(b.language || "ar-MA")}. DESIGN SYSTEM UI/UX PRO MAX OBLIGATOIRE: ${JSON.stringify(designBrief)}. Génère uniquement le contenu commercial adapté à ce design system, sans HTML/CSS et sans inventer témoignages, chiffres, certifications, garanties, urgence ou caractéristiques. Tous les titres de sections et tout le contenu doivent être dans la langue demandée; ne mélange jamais français et arabe/darija. Retourne UNIQUEMENT JSON valide: {"headline":"","subheadline":"","description":"","benefits":["","","",""],"cta":"","delivery":"","problem":"","solution":"","features_title":"","features":["","",""],"how_title":"","how_steps":["","",""],"trust_title":"","trust_points":["","",""],"faq":[{"question":"","answer":""},{"question":"","answer":""}]}`;
      const ai = await client.responses.create({
        model: "muse-spark-1.3-contributor",
        input: prompt,
        reasoning: { effort: "low" },
        store: false,
      });
      const rawAi = String(ai.output_text || "").trim();
      let generated: any;
      try {
        const cleaned = rawAi.replace(/\`\`\`json|\`\`\`/gi, "").trim(),
          start = cleaned.indexOf("{"),
          end = cleaned.lastIndexOf("}");
        if (start < 0 || end <= start) throw new Error("Réponse non JSON");
        generated = JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        throw new Error(
          "Meta AI n’a pas retourné un JSON valide. Réessaie la génération. Réponse reçue: " + rawAi.slice(0, 180),
        );
      }
      const rawOrder = String(ds.landing["Section Order"] || "").toLowerCase();
      const sectionOrder = selectedTemplate.sectionOrder.length
        ? selectedTemplate.sectionOrder
        : [
            "hero",
            ...(rawOrder.includes("problem") ? ["problem"] : []),
            "benefits",
            "features",
            ...(rawOrder.includes("demo") || rawOrder.includes("how") ? ["how"] : []),
            "order",
            "trust",
            "faq",
          ];
      const imageTextId = "custom-ai-image-text",
        galleryId = "custom-ai-gallery";
      defaults = {
        ...defaults,
        ...generated,
        characteristics,
        builder_template: selectedTemplate.id,
        builder_pattern: selectedTemplate.pattern,
        landing_template_id: selectedTemplate.id,
        landing_template_family: selectedTemplate.visualFamily || "conversion",
        landing_template_accent: selectedTemplate.accent,
        landing_template_dark: selectedTemplate.dark === true,
        order_form_style: selectedTemplate.formStyle,
        custom_sections: {
          [imageTextId]: {
            type: "imageText",
            title: generated.features_title || generated.headline || name,
            text: generated.description || String(b.description || ""),
            image: productImages[1],
          },
          [galleryId]: { type: "gallery", title: "Galerie produit", images: productImages },
        },
        design_profile: ds.style["Style ID"] || ds.style["Style Category"],
        design_system: ds,
        section_order: Array.from(
          new Set(["hero", imageTextId, ...sectionOrder.filter((x: string) => x !== "hero"), galleryId]),
        ),
      };
    }
    await s
      .from("landing_pages")
      .update({ seo: { ...((page.seo as any) || {}), images: productImages, ai_content: defaults } })
      .eq("id", page.id)
      .eq("workspace_id", workspaceId);
    return NextResponse.json(
      { page: { ...page, seo: { ...((page.seo as any) || {}), images: productImages, ai_content: defaults } } },
      { status: 201 },
    );
  } catch (e: any) {
    reportError(e, "api/pages");
    return NextResponse.json({ error: publicMessage(e) }, { status: e.message === "Non autorisé" ? 401 : 500 });
  }
}
export const POST = withLandingInvalidation(POSTHandler);
