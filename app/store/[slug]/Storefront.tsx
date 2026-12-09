"use client";
import { useEffect, useMemo, useState } from "react";
import { normalizeStoreSettings } from "../../../lib/store-settings";
import { getBenchmarkTemplateRuntime } from "@landpro/shared/benchmark-template-registry";
import { isStoreProV2 } from "@landpro/shared/store-pro-v2";
import { getStoreTemplate } from "@landpro/shared/store-templates";
import SeriesStore from "../../../components/store-templates/SeriesStore";
import WhatsAppButton, { whatsappDigits } from "../../../components/store-templates/WhatsAppButton";
function UiIcon({ kind }: { kind: "truck" | "cash" | "check" | "play" }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (kind === "truck")
    return (
      <svg {...common}>
        <path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z" />
        <circle cx="7" cy="18" r="2" />
        <circle cx="18" cy="18" r="2" />
      </svg>
    );
  if (kind === "cash")
    return (
      <svg {...common}>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <circle cx="12" cy="12" r="3" />
        <path d="M7 9H6v1M17 15h1v-1" />
      </svg>
    );
  if (kind === "play")
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="m10 8 6 4-6 4z" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}
export default function Storefront({ store, products, page = "home" }: { store: any; products: any[]; page?: string }) {
  const [previewStore, setPreviewStore] = useState(store);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "LANDPRO_STORE_PREVIEW" && e.data.store) {
        setPreviewStore((v: any) => ({ ...v, ...e.data.store, settings: e.data.store.settings || v.settings }));
      }
    };
    window.addEventListener("message", onMessage);
    window.parent !== window && window.parent.postMessage({ type: "LANDPRO_PREVIEW_READY" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);
  store = previewStore;
  // aperçu dans l'éditeur de boutique : sections cliquables (templates de série)
  const [editingPreview, setEditingPreview] = useState(false);
  useEffect(() => {
    setEditingPreview(window.parent !== window && new URLSearchParams(window.location.search).get("preview") === "1");
  }, []);
  const cfg = normalizeStoreSettings(store.settings),
    proV2 = isStoreProV2(cfg),
    pro = cfg.proV2 || {},
    proDesign = pro.design || {},
    rtl = store.locale === "ar" || store.locale === "darija",
    benchmark = getBenchmarkTemplateRuntime(cfg.benchmarkNicheId),
    [cart, setCart] = useState<any[]>([]),
    [open, setOpen] = useState(false),
    [mobileMenu, setMobileMenu] = useState(false),
    [sent, setSent] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [q, setQ] = useState(""),
    [catalogCategory, setCatalogCategory] = useState(""),
    [catalogSize, setCatalogSize] = useState(""),
    [catalogColor, setCatalogColor] = useState(""),
    [catalogSort, setCatalogSort] = useState("featured"),
    [catalogCols, setCatalogCols] = useState(0),
    [productSelections, setProductSelections] = useState<Record<string, Record<string, string>>>({}),
    [heroSlide, setHeroSlide] = useState(0);
  // Recherche et catégorie passées dans l'URL (?q=…&category=…) : barre de recherche, liens de catégories
  useEffect(() => {
    const u = new URLSearchParams(window.location.search);
    if (u.get("q")) setQ(u.get("q") || "");
    if (u.get("category")) setCatalogCategory(u.get("category") || "");
  }, []);
  const heroImages = useMemo(() => {
    const list = Array.isArray(cfg.heroImages)
      ? cfg.heroImages.filter((x: any) => typeof x === "string" && x.trim())
      : [];
    return list.length ? list : cfg.heroImage ? [cfg.heroImage] : [];
  }, [cfg.heroImages, cfg.heroImage]);
  useEffect(() => {
    setHeroSlide(0);
  }, [heroImages.join("|"), cfg.heroTransition, cfg.heroEffect, cfg.heroPosition]);
  useEffect(() => {
    if (heroImages.length < 2) return;
    const t = setInterval(
      () => setHeroSlide((v) => (v + 1) % heroImages.length),
      Math.max(2500, Number(cfg.heroSlideDuration || 5) * 1000),
    );
    return () => clearInterval(t);
  }, [heroImages.join("|"), cfg.heroSlideDuration]);
  // WhatsApp : numéro de la boutique, sinon celui des Paramètres du compte
  const whatsapp = whatsappDigits(cfg.whatsapp || store.workspace_whatsapp);
  cfg.whatsapp = whatsapp;
  const base = "/store/" + store.slug,
    total = useMemo(() => cart.reduce((n, x) => n + Number(x.price) * x.qty, 0), [cart]),
    visible =
      Array.isArray(cfg.selectedProductIds) && cfg.selectedProductIds.length
        ? cfg.selectedProductIds.map((id: string) => products.find((p: any) => p.id === id)).filter(Boolean)
        : products,
    categories = [...new Set(visible.map((p: any) => p.specifications?.category).filter(Boolean))] as string[],
    sizes = [
      ...new Set(visible.flatMap((p: any) => (Array.isArray(p.specifications?.sizes) ? p.specifications.sizes : []))),
    ] as string[],
    colors = [
      ...new Set(visible.flatMap((p: any) => (Array.isArray(p.specifications?.colors) ? p.specifications.colors : []))),
    ] as string[],
    filtered = visible
      .filter((p: any) => p.name?.toLowerCase().includes(q.toLowerCase()))
      .filter((p: any) => !catalogCategory || p.specifications?.category === catalogCategory)
      .filter((p: any) => !catalogSize || (p.specifications?.sizes || []).includes(catalogSize))
      .filter((p: any) => !catalogColor || (p.specifications?.colors || []).includes(catalogColor))
      .sort((a: any, b: any) =>
        catalogSort === "price-asc"
          ? Number(a.price) - Number(b.price)
          : catalogSort === "price-desc"
            ? Number(b.price) - Number(a.price)
            : catalogSort === "name"
              ? String(a.name).localeCompare(String(b.name))
              : 0,
      );
  const txt = rtl
    ? {
        home: "الرئيسية",
        shop: "المتجر",
        delivery: "التوصيل والدفع",
        contact: "تواصل معنا",
        faq: "الأسئلة",
        cart: "السلة",
        add: "أضف للسلة",
        products: "منتجاتنا",
        search: "قلب على منتوج...",
        order: "تأكيد الطلب",
        name: "الاسم الكامل",
        phone: "رقم الهاتف",
        city: "المدينة",
        address: "العنوان",
        cod: "الدفع عند الاستلام",
        success: "تم تسجيل طلبك بنجاح",
        back: "رجع للمتجر",
      }
    : {
        home: "Accueil",
        shop: "Boutique",
        delivery: "Livraison & paiement",
        contact: "Contact",
        faq: "FAQ",
        cart: "Panier",
        add: "Ajouter au panier",
        products: "Nos produits",
        search: "Rechercher un produit...",
        order: "Confirmer la commande",
        name: "Nom complet",
        phone: "Téléphone",
        city: "Ville",
        address: "Adresse",
        cod: "Paiement à la livraison",
        success: "Commande enregistrée avec succès",
        back: "Retour à la boutique",
      };
  function selectOption(productId: string, name: string, value: string) {
    setProductSelections((s) => ({ ...s, [productId]: { ...(s[productId] || {}), [name]: value } }));
  }
  function selectedVariant(p: any) {
    const variants = (p.specifications?.variants || []).filter((v: any) => v.active !== false),
      options = p.specifications?.options || [];
    if (!variants.length || !options.length) return null;
    const selected = productSelections[p.id] || {};
    if (options.some((o: any) => !selected[o.name])) return undefined;
    return variants.find((v: any) => options.every((o: any) => v.options?.[o.name] === selected[o.name])) || undefined;
  }
  function add(p: any) {
    const options = p.specifications?.options || [],
      variants = (p.specifications?.variants || []).filter((v: any) => v.active !== false),
      variant = selectedVariant(p);
    if (variants.length && options.length && !variant)
      return alert(
        rtl ? "اختار الخيارات قبل إضافة المنتج للسلة" : "Choisis les options du produit avant de l’ajouter au panier.",
      );
    if (variant?.stock != null && Number(variant.stock) <= 0)
      return alert(rtl ? "هذا الاختيار غير متوفر" : "Cette variante est en rupture de stock.");
    const price = variant?.price != null ? Number(variant.price) : Number(p.price),
      cartKey = p.id + "::" + (variant?.id || "base"),
      item = {
        ...p,
        price,
        variant_id: variant?.id || null,
        variant_options: variant?.options || {},
        variant_sku: variant?.sku || null,
        cartKey,
        qty: 1,
      };
    setSent(null);
    setCart((c) => {
      const x = c.find((v) => v.cartKey === cartKey);
      return x ? c.map((v) => (v.cartKey === cartKey ? { ...v, qty: Math.min(10, v.qty + 1) } : v)) : [...c, item];
    });
    setOpen(true);
  }
  async function order(e: any) {
    e.preventDefault();
    if (!cart.length) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const r = await fetch("/api/store-order", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            slug: store.slug,
            items: cart.map((x) => ({ id: x.id, qty: x.qty, variant_id: x.variant_id || null })),
            name: f.get("name"),
            phone: f.get("phone"),
            city: f.get("city"),
            address: f.get("address"),
          }),
        }),
        x = await r.json().catch(() => ({ error: "Réponse serveur invalide" }));
      if (!r.ok) {
        alert(x.error || "Erreur lors de la commande");
        return;
      }
      setSent(x);
      setCart([]);
    } catch (err: any) {
      alert(err?.message || "Impossible d’envoyer la commande");
    } finally {
      setBusy(false);
    }
  }
  const productSlug = page.startsWith("product/") ? decodeURIComponent(page.slice(8)) : "",
    product = productSlug ? products.find((p: any) => p.slug === productSlug || p.id === productSlug) : null;
  const structuralSplit =
      benchmark.referencePath != null &&
      benchmark.id !== "ecommerce" &&
      benchmark.id !== "ecommerce-luxury" &&
      benchmark.id !== "automotive" &&
      benchmark.id !== "beauty-spa" &&
      benchmark.id !== "fitness-gym",
    heroFallback = visible.find((p: any) => Array.isArray(p.image_urls) && p.image_urls[0])?.image_urls?.[0];
  const nativeHero = (
    <section
      className={
        "ps-hero ps-hero-media benchmark-hero benchmark-hero-" +
        benchmark.hero +
        " benchmark-reference-" +
        benchmark.id +
        (structuralSplit ? " benchmark-hero-structural" : "") +
        " ps-hero-effect-" +
        (cfg.heroEffect || "zoom") +
        " ps-hero-transition-" +
        (cfg.heroTransition || "fade")
      }
      style={
        {
          "--ps-hero-overlay": cfg.heroOverlayColor || "#111827",
          "--ps-hero-overlay-alpha": String((cfg.heroOverlay ?? 45) / 100),
          "--ps-hero-position": cfg.heroPosition || "center",
          "--ps-hero-height": (cfg.heroHeightDesktop || 520) + "px",
          "--ps-hero-height-mobile": (cfg.heroHeightMobile || 420) + "px",
        } as any
      }
    >
      <div className="ps-hero-slides" aria-hidden="true">
        {heroImages.map((src: string, i: number) => (
          <div
            key={src + i}
            className={"ps-hero-bg " + (i === heroSlide ? "is-active" : "")}
            style={{ backgroundImage: `url("${src}")` }}
          ></div>
        ))}
      </div>
      <div className="ps-hero-shade" aria-hidden="true"></div>
      <div className="ps-hero-content">
        <small>{cfg.heroEyebrow || cfg.aiNiche || "LANDPRO STORE"}</small>
        <h1>{cfg.heroTitle || store.name}</h1>
        <p>{cfg.heroText}</p>
        <div className="ps-hero-actions">
          <a href={base + "/shop"}>{cfg.heroButton || txt.shop}</a>
          {cfg.heroSecondaryButton && (
            <a className="ps-hero-secondary" href={base + "/delivery"}>
              {cfg.heroSecondaryButton}
            </a>
          )}
        </div>
      </div>
      {structuralSplit && (
        <div className="benchmark-hero-visual">
          {heroImages[heroSlide] || heroFallback ? (
            <img src={heroImages[heroSlide] || heroFallback} alt={cfg.heroTitle || store.name} />
          ) : (
            <div className="benchmark-hero-art" aria-hidden="true" />
          )}
          <div className="benchmark-hero-proof">
            <b>{visible.length}</b>
            <span>{rtl ? "منتجات مختارة" : "sélections premium"}</span>
          </div>
        </div>
      )}
    </section>
  );
  const productCards = (list: any[]) => (
    <div
      className={
        "ps-grid benchmark-grid benchmark-grid-" +
        benchmark.catalog +
        " ps-card-style-" +
        (cfg.productCardStyle || "modern")
      }
      style={
        {
          "--ps-product-cols-desktop": cfg.productColumnsDesktop || 4,
          "--ps-product-cols-tablet": cfg.productColumnsTablet || 3,
          "--ps-product-cols-mobile": cfg.productColumnsMobile || 2,
        } as any
      }
    >
      {list.map((p: any) => {
        const img = Array.isArray(p.image_urls) ? p.image_urls[0] : null,
          old = Number(p.compare_at_price) || 0,
          price = Number(p.price) || 0,
          discount = old > price && price > 0 ? Math.round((1 - price / old) * 100) : 0,
          mode = cfg.productBadgeMode || "discount",
          badge =
            mode === "discount"
              ? discount
                ? "-" + discount + "%"
                : ""
              : mode === "new"
                ? rtl
                  ? "جديد"
                  : "Nouveau"
                : mode === "bestseller"
                  ? "Best Seller"
                  : mode === "free-delivery"
                    ? rtl
                      ? "توصيل مجاني"
                      : "Livraison gratuite"
                    : mode === "custom"
                      ? cfg.productBadgeText || ""
                      : "",
          ratio =
            cfg.productImageRatio === "original"
              ? "auto"
              : cfg.productImageRatio === "portrait"
                ? "4/5"
                : cfg.productImageRatio === "landscape"
                  ? "16/9"
                  : "1/1";
        return (
          <article
            key={p.id}
            className={
              "ps-product-card benchmark-product-card benchmark-card-" +
              benchmark.productCard +
              (structuralSplit ? " benchmark-card-structural" : "")
            }
            style={{ "--ps-product-ratio": ratio } as any}
          >
            <div
              className={"ps-product-media benchmark-product-media benchmark-product-media-" + benchmark.productCard}
            >
              {badge && (
                <span
                  className={
                    "ps-product-badge ps-badge-" +
                    (cfg.productBadgeStyle || "pill") +
                    " ps-badge-" +
                    (cfg.productBadgePosition || "top-left")
                  }
                  style={{ background: cfg.productBadgeColor || "#111827", color: cfg.productBadgeTextColor || "#fff" }}
                >
                  {badge}
                </span>
              )}
              {img ? (
                <a href={base + "/product/" + encodeURIComponent(p.slug || p.id)}>
                  <img src={img} alt={p.name} />
                </a>
              ) : (
                <div className="ps-noimg">PRODUCT</div>
              )}
            </div>
            <div>
              <h3>
                <a href={base + "/product/" + encodeURIComponent(p.slug || p.id)}>{p.name}</a>
              </h3>
              {cfg.productShowDescription !== false && <p>{p.short_description || ""}</p>}
              <span>
                {cfg.productShowComparePrice !== false && p.compare_at_price && <s>{p.compare_at_price} DH</s>}
                <b>{p.price} DH</b>
              </span>
              {page === "shop" &&
                cfg.catalogShowColors !== false &&
                Array.isArray(p.specifications?.colors) &&
                p.specifications.colors.length > 0 && (
                  <div className="ps-product-options ps-color-options">
                    {p.specifications.colors.slice(0, 6).map((x: string) => (
                      <button type="button" key={x} title={x} onClick={() => setCatalogColor(x)}>
                        <i style={{ background: x }}></i>
                        {x}
                      </button>
                    ))}
                  </div>
                )}
              {page === "shop" &&
                cfg.catalogShowSizes !== false &&
                Array.isArray(p.specifications?.sizes) &&
                p.specifications.sizes.length > 0 && (
                  <div className="ps-product-options ps-size-options">
                    {p.specifications.sizes.slice(0, 8).map((x: string) => (
                      <button type="button" key={x} onClick={() => setCatalogSize(x)}>
                        {x}
                      </button>
                    ))}
                  </div>
                )}
              {cfg.productShowButton !== false && <button onClick={() => add(p)}>{txt.add}</button>}
            </div>
          </article>
        );
      })}
    </div>
  );
  const customKey = page === "home" ? "home" : page === "shop" ? "shop" : product ? "product" : page;
  const customBlocks = Array.isArray(cfg.pageSections?.[customKey])
    ? cfg.pageSections[customKey].filter((b: any) => b.visible !== false)
    : [];
  const customSections = customBlocks.map((b: any) => {
    const l = b.layout || {},
      cols = Number(l.columns) || undefined;
    return (
      <section
        className={
          "ps-custom ps-custom-" +
          b.type +
          " ps-variant-" +
          (b.variant || "default") +
          " ps-width-" +
          (l.width || "contained") +
          (l.hideDesktop ? " ps-hide-desktop" : "") +
          (l.hideMobile ? " ps-hide-mobile" : "")
        }
        style={
          {
            "--ps-section-py": (l.paddingY ?? 40) + "px",
            "--ps-section-radius": (l.radius ?? 12) + "px",
            "--ps-section-bg":
              l.background && l.background !== "transparent"
                ? l.background
                : "var(--ps-store-bg,var(--tpl-bg,var(--ps-surface,#fff)))",
            "--ps-section-align": l.align || "center",
            "--ps-section-cols": cols || undefined,
            "--ps-mobile-cols": Number(l.mobileColumns) || undefined,
            "--ps-mobile-py": (l.mobilePaddingY ?? 24) + "px",
            "--ps-border-color": l.borderColor || "#e5e7eb",
            "--ps-border-width": (l.borderWidth ?? 0) + "px",
            "--ps-opacity": (l.opacity ?? 100) / 100,
            "--ps-gap": (l.gap ?? 18) + "px",
            "--ps-shadow":
              l.shadow === "soft"
                ? "0 8px 24px rgba(15,23,42,.08)"
                : l.shadow === "card"
                  ? "0 12px 32px rgba(15,23,42,.12)"
                  : l.shadow === "floating"
                    ? "0 18px 50px rgba(15,23,42,.16)"
                    : l.shadow === "premium"
                      ? "0 24px 70px rgba(15,23,42,.20)"
                      : "none",
            "--ps-section-fit": l.imageFit || "contain",
            "--ps-image-ratio":
              l.imageRatio === "original"
                ? "auto"
                : l.imageRatio === "portrait"
                  ? "4/5"
                  : l.imageRatio === "landscape"
                    ? "16/9"
                    : "1/1",
          } as any
        }
        key={b.id}
      >
        {b.type === "benefits" ? (
          <div className="ps-component-benefits">
            {b.title && <h2>{b.title}</h2>}
            <div>
              {(b.items || []).map((it: string, i: number) => (
                <article key={i}>
                  <i>
                    <UiIcon kind="check" />
                  </i>
                  <b>{it}</b>
                </article>
              ))}
            </div>
          </div>
        ) : b.type === "products" ? (
          <div className="ps-component-products">
            <div className="ps-title">
              <h2>{b.title || txt.products}</h2>
              <a href={base + "/shop"}>{rtl ? "شوف الكل" : "Voir tout"} →</a>
            </div>
            {productCards(visible.slice(0, 4))}
          </div>
        ) : b.type === "reviews" ? (
          <div className="ps-component-reviews">
            <h2>{b.title}</h2>
            {b.text && <p className="ps-page-intro">{b.text}</p>}
            {b.items?.length > 0 && (
              <div>
                {b.items.map((it: string, i: number) => (
                  <blockquote key={i}>
                    <p>{it}</p>
                  </blockquote>
                ))}
              </div>
            )}
          </div>
        ) : b.type === "spacer" ? (
          <div style={{ height: 64 }} />
        ) : b.type === "gallery" ? (
          <div className="ps-custom-gallery">
            {(b.images || []).map((im: string, i: number) => (
              <img src={im} alt="" key={i} />
            ))}
          </div>
        ) : b.type === "image" ? (
          <>{b.image && <img src={b.image} alt={b.title || ""} />}</>
        ) : b.type === "video" ? (
          <>
            {b.url && (
              <a className="ps-custom-video" href={b.url} target="_blank" rel="noreferrer">
                <UiIcon kind="play" /> {rtl ? "شاهد الفيديو" : "Voir la vidéo"}
              </a>
            )}
          </>
        ) : (
          <div className={b.type === "imageText" ? "ps-custom-split" : ""}>
            {b.image && <img src={b.image} alt={b.title || ""} />}
            <div>
              {b.title && <h2>{b.title}</h2>}
              {b.text && <p>{b.text}</p>}
              {b.button && <a href={b.type === "whatsapp" ? b.url || "#" : b.url || base + "/shop"}>{b.button}</a>}
            </div>
          </div>
        )}
      </section>
    );
  });
  const proSections =
    proV2 && page === "home" ? (
      <div className="pro-v2-sections">
        <section className="pro-promo">
          <div>
            <small>{rtl ? "عرض خاص" : "OFFRE SPÉCIALE"}</small>
            <h2>{cfg.promoTitle || (rtl ? "اكتشف اختياراتنا المميزة" : "Une sélection pensée pour vous")}</h2>
            <p>{cfg.promoText || cfg.collectionSubtitle || cfg.heroText}</p>
            <a href={base + "/shop"}>{rtl ? "تسوق الآن" : "Découvrir"} →</a>
          </div>
          {(heroImages[1] || heroFallback) && <img src={heroImages[1] || heroFallback} alt="" />}
        </section>
        <section className="pro-offers">
          <div className="pro-section-head">
            <small>{rtl ? "اختار العرض" : "CHOISISSEZ VOTRE OFFRE"}</small>
            <h2>{rtl ? "أكثر كلما وفرت أكثر" : "Plus vous choisissez, plus vous économisez"}</h2>
          </div>
          <div className="pro-offer-grid">
            {[
              { q: 1, b: "", s: "" },
              { q: 2, b: rtl ? "الأكثر اختيارا" : "Le plus choisi", s: "-10%" },
              { q: 3, b: rtl ? "أفضل قيمة" : "Meilleure valeur", s: "-15%" },
            ].map((o, i) => (
              <a href={base + "/shop"} className={"pro-offer-card " + (i === 1 ? "is-featured" : "")} key={o.q}>
                {o.b && <em>{o.b}</em>}
                <strong>
                  {o.q} {rtl ? "قطعة" : "pièce" + (o.q > 1 ? "s" : "")}
                </strong>
                <span>{o.s || (rtl ? "السعر العادي" : "Prix standard")}</span>
                <i>→</i>
              </a>
            ))}
          </div>
        </section>
        <section className="pro-ugc">
          <div className="pro-section-head">
            <small>COMMUNAUTÉ</small>
            <h2>{cfg.reviewsTitle || (rtl ? "تجارب زبنائنا" : "L'expérience de nos clients")}</h2>
            <p>{cfg.reviewsContent?.intro || cfg.brandContent?.positioning || ""}</p>
          </div>
          <div className="pro-ugc-grid">
            {visible.slice(0, 3).map((p: any, i: number) => {
              const im = p.image_urls?.[i % Math.max(1, p.image_urls?.length || 1)] || p.image_urls?.[0];
              return (
                <article key={p.id}>
                  {im && <img src={im} alt={p.name} />}
                  <div>
                    <span>★★★★★</span>
                    <b>{p.name}</b>
                    <p>{rtl ? "منتج مختار من المتجر" : "Sélection de la boutique"}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    ) : null;
  const nativeBenefits = (
    <section className={"ps-benchmark-benefits benchmark-benefits-" + benchmark.trust}>
      <div>
        <small>{rtl ? "لماذا نحن" : "POURQUOI NOUS"}</small>
        <h2>{cfg.benefitsTitle || (rtl ? "تجربة مصممة من أجلك" : "Une expérience pensée pour vous")}</h2>
      </div>
      <div className="ps-benchmark-benefit-grid">
        {(Array.isArray(cfg.trustContent?.items) && cfg.trustContent.items.length
          ? cfg.trustContent.items
          : [
              rtl ? "اختيار بعناية" : "Sélection soignée",
              rtl ? "خدمة موثوقة" : "Service fiable",
              rtl ? "تجربة بسيطة" : "Expérience simple",
            ]
        )
          .slice(0, 3)
          .map((x: string, i: number) => (
            <article key={i}>
              <span>{String(i + 1).padStart(2, "0")}</span>
              <h3>{x}</h3>
            </article>
          ))}
      </div>
    </section>
  );
  const nativeAbout = (
    <section className="ps-benchmark-about">
      <div>
        <small>{store.name}</small>
        <h2>{cfg.aboutTitle || (rtl ? "مصمم لحياة أفضل" : "Pensé pour une meilleure expérience")}</h2>
        <p>{cfg.aboutText || cfg.heroText || cfg.collectionSubtitle}</p>
        <a href={base + "/shop"}>{rtl ? "اكتشف المجموعة" : "Découvrir la collection"} →</a>
      </div>
      {(heroImages[0] || heroFallback) && <img src={heroImages[0] || heroFallback} alt={store.name} />}
    </section>
  );
  const renderHomeSection = (id: string) => {
    if (id.startsWith("native:")) {
      const key = id.slice(7);
      const section =
        key === "hero" ? (
          nativeHero
        ) : key === "benefits" ? (
          nativeBenefits
        ) : key === "about" ? (
          nativeAbout
        ) : key === "products" && cfg.showProducts !== false ? (
          <section
            className={
              "ps-catalog benchmark-catalog benchmark-catalog-" +
              benchmark.catalog +
              " benchmark-reference-" +
              benchmark.id
            }
          >
            <div className="ps-title">
              <small>STORE</small>
              <h2>{cfg.collectionTitle || txt.products}</h2>
              {cfg.collectionSubtitle && <p>{cfg.collectionSubtitle}</p>}
              <a href={base + "/shop"}>{rtl ? "شوف الكل" : "Voir tout"} →</a>
            </div>
            {productCards(visible.slice(0, 8))}
          </section>
        ) : key === "trust" && cfg.showTrust !== false ? (
          <section className={"ps-trust benchmark-trust benchmark-trust-" + benchmark.trust}>
            {(Array.isArray(cfg.trustContent?.items) && cfg.trustContent.items.length
              ? cfg.trustContent.items
              : [rtl ? "التوصيل فالمغرب" : "Livraison Maroc", txt.cod, rtl ? "خدمة الزبناء" : "Service client"]
            ).map((x: string, i: number) => (
              <span key={i}>
                <UiIcon kind={i % 3 === 0 ? "truck" : i % 3 === 1 ? "cash" : "check"} /> {x}
              </span>
            ))}
          </section>
        ) : key === "faq" && cfg.showFaq !== false && Array.isArray(cfg.faq) ? (
          <section className="ps-faq">
            <small>FAQ</small>
            <h2>{txt.faq}</h2>
            {cfg.faq.slice(0, 3).map((x: any, i: number) => (
              <details key={i}>
                <summary>{x.q}</summary>
                <p>{x.a}</p>
              </details>
            ))}
          </section>
        ) : null;
      return section ? (
        <div key={id} className="ps-unified-native">
          {section}
        </div>
      ) : null;
    }
    const i = customBlocks.findIndex((b: any) => b.id === id);
    return i >= 0 ? customSections[i] : null;
  };
  const benchmarkNativeOrder = benchmark.sections
    .filter((id: string) => ["hero", "benefits", "about", "products", "trust", "faq"].includes(id))
    .map((id: string) => "native:" + id);
  const configuredNative = (cfg.sectionOrder || [])
    .filter((id: string) => id !== "footer")
    .map((id: string) => "native:" + id);
  const defaultHomeOrder = (
    cfg.benchmarkNicheId
      ? benchmarkNativeOrder
      : configuredNative.length
        ? configuredNative
        : ["native:hero", "native:products", "native:trust", "native:faq"]
  ).concat(customBlocks.map((b: any) => b.id));
  let body: any;
  if (product) {
    const variant = selectedVariant(product),
      imgs = Array.isArray(product.image_urls) ? product.image_urls : [],
      displayImgs = variant?.image ? [variant.image, ...imgs.filter((x: string) => x !== variant.image)] : imgs,
      displayPrice = variant?.price != null ? variant.price : product.price,
      displayCompare = variant?.compare_at_price != null ? variant.compare_at_price : product.compare_at_price,
      opts = product.specifications?.options || [];
    body = (
      <section className="ps-product-page">
        <a className="ps-back" href={base + "/shop"}>
          ← {txt.back}
        </a>
        <div className="ps-product-detail">
          <div className="ps-product-gallery">
            {displayImgs.length ? (
              displayImgs.map((im: string, i: number) => <img key={i} src={im} alt={product.name} />)
            ) : (
              <div className="ps-noimg">PRODUCT</div>
            )}
          </div>
          <div className="ps-product-info">
            <small>{cfg.aiNiche || "STORE"}</small>
            <h1>{product.name}</h1>
            <div className="ps-product-price">
              {displayCompare && <s>{displayCompare} DH</s>}
              <b>{displayPrice} DH</b>
            </div>
            <p>{product.description || product.short_description}</p>
            {opts.map((o: any) => (
              <div className="ps-variant-option" key={o.name}>
                <b>{o.name}</b>
                <div>
                  {o.values.map((v: string) => {
                    const selected = productSelections[product.id]?.[o.name] === v;
                    return (
                      <button
                        type="button"
                        className={selected ? "active" : ""}
                        key={v}
                        onClick={() => selectOption(product.id, o.name, v)}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {variant && (
              <small className="ps-variant-stock">
                {variant.stock == null
                  ? ""
                  : Number(variant.stock) > 0
                    ? rtl
                      ? "متوفر"
                      : "En stock · " + variant.stock
                    : rtl
                      ? "غير متوفر"
                      : "Rupture de stock"}
              </small>
            )}
            <button onClick={() => add(product)} disabled={variant?.stock != null && Number(variant.stock) <= 0}>
              {txt.add}
            </button>
            <div className="ps-product-trust">
              <span>
                <UiIcon kind="truck" /> Livraison Maroc
              </span>
              <span>
                <UiIcon kind="cash" /> {txt.cod}
              </span>
              <span>
                <UiIcon kind="check" /> Service client
              </span>
            </div>
          </div>
        </div>
      </section>
    );
  } else if (page === "shop") {
    const cols = catalogCols || Number(cfg.catalogColumnsDesktop || 4);
    body = (
      <section className="ps-shop-page ps-catalog-page">
        <div className="ps-catalog-toolbar">
          <b>
            {filtered.length} {rtl ? "منتج" : "produits"}
          </b>
          <div className="ps-catalog-view">
            {[2, 3, 4, 5].map((n) => (
              <button
                key={n}
                className={cols === n ? "active" : ""}
                onClick={() => setCatalogCols(n)}
                aria-label={n + " colonnes"}
              >
                {Array.from({ length: Math.min(n, 5) }, (_, i) => (
                  <i key={i} />
                ))}
              </button>
            ))}
          </div>
          {cfg.catalogShowSort !== false && (
            <label>
              <small>{rtl ? "ترتيب" : "Trier par :"}</small>
              <select value={catalogSort} onChange={(e) => setCatalogSort(e.target.value)}>
                <option value="featured">Featured</option>
                <option value="price-asc">Prix croissant</option>
                <option value="price-desc">Prix décroissant</option>
                <option value="name">Nom A-Z</option>
              </select>
            </label>
          )}
        </div>
        <div className="ps-catalog-layout">
          {cfg.catalogShowFilters !== false && (
            <aside className="ps-catalog-filters">
              <input className="ps-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={txt.search} />
              <div className="ps-filter-group">
                <h3>Disponibilité</h3>
                <button
                  className={!catalogCategory && !catalogSize && !catalogColor ? "active" : ""}
                  onClick={() => {
                    setCatalogCategory("");
                    setCatalogSize("");
                    setCatalogColor("");
                  }}
                >
                  ○ {rtl ? "الكل" : "Tous"} <span>{visible.length}</span>
                </button>
                <button>
                  ○ {rtl ? "متوفر" : "En stock"}{" "}
                  <span>{visible.filter((p: any) => p.specifications?.stock !== 0).length}</span>
                </button>
              </div>
              {categories.length > 0 && (
                <div className="ps-filter-group">
                  <h3>Catégorie</h3>
                  {categories.map((x) => (
                    <button
                      key={x}
                      className={catalogCategory === x ? "active" : ""}
                      onClick={() => setCatalogCategory(catalogCategory === x ? "" : x)}
                    >
                      ○ {x}
                      <span>{visible.filter((p: any) => p.specifications?.category === x).length}</span>
                    </button>
                  ))}
                </div>
              )}
              {cfg.catalogShowSizes !== false && sizes.length > 0 && (
                <div className="ps-filter-group">
                  <h3>Size</h3>
                  <div className="ps-filter-chips">
                    {sizes.map((x) => (
                      <button
                        key={x}
                        className={catalogSize === x ? "active" : ""}
                        onClick={() => setCatalogSize(catalogSize === x ? "" : x)}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {cfg.catalogShowColors !== false && colors.length > 0 && (
                <div className="ps-filter-group">
                  <h3>Couleurs</h3>
                  <div className="ps-filter-colors">
                    {colors.map((x) => (
                      <button
                        key={x}
                        className={catalogColor === x ? "active" : ""}
                        onClick={() => setCatalogColor(catalogColor === x ? "" : x)}
                        title={x}
                      >
                        <i style={{ background: x }}></i>
                        <span>{x}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          )}
          <div
            className={"ps-catalog-results " + (filtered.length === 1 ? "is-single" : "")}
            style={{ "--ps-catalog-cols": cols, "--ps-catalog-mobile-cols": cfg.catalogColumnsMobile || 2 } as any}
          >
            {productCards(filtered)}
          </div>
        </div>
      </section>
    );
  } else if (page === "delivery") {
    const dc = cfg.deliveryContent || {},
      pts =
        Array.isArray(dc.points) && dc.points.length
          ? dc.points
          : rtl
            ? ["التوصيل لجميع المدن", "الدفع عند الاستلام", "تأكيد الطلب"]
            : ["Livraison partout au Maroc", "Paiement à la livraison", "Confirmation de commande"];
    body = (
      <section className="ps-info-page ps-ai-page">
        <div className="ps-page-head">
          <small>{store.name}</small>
          <h1>{dc.title || txt.delivery}</h1>
          {dc.intro && <p>{dc.intro}</p>}
        </div>
        <div className="ps-info-grid">
          {pts.map((x: string, i: number) => (
            <article key={i}>
              <b>
                <UiIcon kind={i % 3 === 0 ? "truck" : i % 3 === 1 ? "cash" : "check"} /> {x}
              </b>
            </article>
          ))}
        </div>
      </section>
    );
  } else if (page === "contact") {
    const cf = customBlocks.find((b: any) => b.type === "contactForm") || {
      title: rtl ? "رسل لينا رسالة" : "Envoyez-nous un message",
      text: rtl ? "خدمة الزبناء متاحة لمساعدتك" : "Notre équipe vous répondra rapidement.",
      button: rtl ? "إرسال الرسالة" : "Envoyer le message",
      showName: true,
      showEmail: true,
      showPhone: true,
      showSubject: true,
      showMessage: true,
      variant: "card",
    };
    body = (
      <section className="ps-info-page">
        <div className="ps-page-head">
          <small>{store.name}</small>
          <h1>{cfg.contactContent?.title || txt.contact}</h1>
          <p>
            {cfg.contactContent?.intro ||
              (rtl
                ? "عندك سؤال على منتوج ولا الطلب؟ تواصل معانا."
                : "Une question sur un produit ou votre commande ? Contactez-nous.")}
          </p>
        </div>
        <div className={"ps-contact-card ps-contact-" + (cf.variant || "card")}>
          <form
            className="ps-contact-form"
            onSubmit={async (e: any) => {
              e.preventDefault();
              const form = e.currentTarget,
                fd = new FormData(form),
                btn = form.querySelector("button");
              btn.disabled = true;
              const r = await fetch("/api/store-contact", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    storeSlug: store.slug,
                    name: fd.get("name") || "Client",
                    email: fd.get("email"),
                    phone: fd.get("phone"),
                    subject: fd.get("subject") || txt.contact,
                    message: fd.get("message") || "-",
                  }),
                }),
                x = await r.json();
              btn.disabled = false;
              if (!r.ok) return alert(x.error || "Erreur");
              form.reset();
              alert(rtl ? "تم إرسال رسالتك بنجاح" : "Message envoyé avec succès");
            }}
          >
            <h2>{cf.title}</h2>
            {cf.text && <p className="ps-contact-intro">{cf.text}</p>}
            {cf.showName !== false && <input name="name" required placeholder={txt.name} />}{" "}
            {cf.showEmail !== false && (
              <input name="email" type="email" required={!!cf.requiredEmail} placeholder="Email" />
            )}
            {cf.showPhone !== false && (
              <input name="phone" inputMode="tel" required={!!cf.requiredPhone} placeholder={txt.phone} />
            )}{" "}
            {cf.showSubject !== false && <input name="subject" placeholder={rtl ? "الموضوع" : "Sujet"} />}{" "}
            {cf.showMessage !== false && (
              <textarea name="message" required placeholder={rtl ? "الرسالة" : "Votre message"} />
            )}
            <button type="submit">{cf.button || (rtl ? "إرسال الرسالة" : "Envoyer le message")}</button>
            <small>{rtl ? "غادي تلقى الرسالة فلوحة التحكم" : "Le message apparaîtra dans votre Dashboard"}</small>
          </form>
          {cfg.whatsapp && (
            <a href={"https://wa.me/" + String(cfg.whatsapp).replace(/\D/g, "")} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
          )}
        </div>
      </section>
    );
  } else if (page === "faq") {
    body = (
      <section className="ps-faq ps-faq-page ps-ai-page">
        <small>{store.name}</small>
        <h1>{cfg.brandContent?.tagline || txt.faq}</h1>
        {cfg.brandContent?.positioning && <p className="ps-page-intro">{cfg.brandContent.positioning}</p>}
        {(cfg.faq || []).map((x: any, i: number) => (
          <details key={i}>
            <summary>{x.q}</summary>
            <p>{x.a}</p>
          </details>
        ))}
      </section>
    );
  } else if (page === "privacy" || page === "terms" || page === "returns") {
    const titles: any = {
      privacy: rtl ? "الخصوصية" : "Confidentialité",
      terms: rtl ? "الشروط" : "Conditions générales",
      returns: rtl ? "الاستبدال والإرجاع" : "Retours & échanges",
    };
    body = (
      <section className="ps-legal">
        <h1>{titles[page]}</h1>
        <p>
          {rtl
            ? "هاد الصفحة كتوضح المعلومات الأساسية المتعلقة بالمتجر والطلبات. خاص صاحب المتجر يكمل النص القانوني حسب النشاط ديالو قبل الاستعمال التجاري."
            : "Cette page présente les informations de base de la boutique. Le marchand doit compléter et adapter le contenu juridique à son activité avant utilisation commerciale."}
        </p>
      </section>
    );
  } else {
    const native: any = {
      hero: nativeHero,
      products:
        cfg.showProducts !== false ? (
          <section className="ps-catalog">
            <div className="ps-title">
              <small>STORE</small>
              <h2>{cfg.collectionTitle || txt.products}</h2>
              <a href={base + "/shop"}>{rtl ? "شوف الكل" : "Voir tout"} →</a>
            </div>
            {productCards(visible.slice(0, 8))}
          </section>
        ) : null,
      trust:
        cfg.showTrust !== false ? (
          <section className="ps-trust">
            <span>
              <UiIcon kind="truck" /> Livraison Maroc
            </span>
            <span>
              <UiIcon kind="cash" /> {txt.cod}
            </span>
            <span>
              <UiIcon kind="check" /> Service client
            </span>
          </section>
        ) : null,
      faq:
        cfg.showFaq !== false && Array.isArray(cfg.faq) ? (
          <section className="ps-faq">
            <small>FAQ</small>
            <h2>{txt.faq}</h2>
            {cfg.faq.slice(0, 3).map((x: any, i: number) => (
              <details key={i}>
                <summary>{x.q}</summary>
                <p>{x.a}</p>
              </details>
            ))}
          </section>
        ) : null,
    };
    const order = (cfg.sectionOrder || ["hero", "products", "trust", "faq"]).filter((x: string) => x !== "footer");
    body = (
      <>
        {Array.isArray(cfg.categories) && (
          <div className="ps-categories">
            {cfg.categories.map((x: string) => (
              <span key={x}>{x}</span>
            ))}
          </div>
        )}
        {order.map((id: string) => (
          <div className={"ps-native-wrap ps-native-" + id} key={id}>
            {native[id]}
          </div>
        ))}
      </>
    );
  }
  const drawer = open ? (
    <div className="ps-drawer-wrap" onClick={() => setOpen(false)}>
      <aside className="ps-drawer" onClick={(e) => e.stopPropagation()}>
        <button className="ps-close" onClick={() => setOpen(false)}>
          ×
        </button>
        <h2>{txt.cart}</h2>
        {sent ? (
          <div className="ps-success">
            ✓ {txt.success}
            <small>{sent.order_number}</small>
          </div>
        ) : (
          <>
            {cart.map((x) => (
              <div className="ps-cart-row" key={x.cartKey || x.id}>
                <span>
                  <b>{x.name}</b>
                  {x.variant_options && Object.keys(x.variant_options).length > 0 && (
                    <small>
                      {Object.entries(x.variant_options)
                        .map(([k, v]) => k + ": " + v)
                        .join(" · ")}
                    </small>
                  )}
                  <small>
                    {x.qty} × {x.price} DH
                  </small>
                </span>
                <button onClick={() => setCart((c) => c.filter((v) => (v.cartKey || v.id) !== (x.cartKey || x.id)))}>
                  ×
                </button>
              </div>
            ))}
            {cart.length > 0 && (
              <>
                <div className="ps-total">
                  <span>Total</span>
                  <b>{total} DH</b>
                </div>
                <form onSubmit={order}>
                  <input name="name" required placeholder={txt.name} />
                  <input name="phone" required inputMode="tel" placeholder={txt.phone} />
                  <input name="city" placeholder={txt.city} />
                  <textarea name="address" placeholder={txt.address} />
                  <button disabled={busy}>{busy ? "..." : txt.order + " · " + total + " DH"}</button>
                </form>
                <small className="ps-cod">💵 {txt.cod}</small>
              </>
            )}
          </>
        )}
      </aside>
    </div>
  ) : null;
  // Templates de boutique par séries (Série 1…) : mise en page dédiée,
  // même panier, mêmes pages internes et même commande.
  const whatsappButton =
    whatsapp && cfg.showWhatsapp !== false ? (
      <WhatsAppButton phone={whatsapp} storeName={store.name} productName={product?.name} rtl={rtl} />
    ) : null;
  const seriesTemplate = getStoreTemplate(store.template_id);
  if (seriesTemplate)
    return (
      <SeriesStore
        t={seriesTemplate}
        store={store}
        cfg={cfg}
        products={visible}
        page={page}
        rtl={rtl}
        base={base}
        txt={txt}
        product={product}
        variants={{ productSelections, selectOption, selectedVariant }}
        extra={
          page === "home"
            ? undefined
            : page === "contact"
              ? customSections.filter((b: any) => b.props?.className?.indexOf("contactForm") < 0)
              : customSections
        }
        drawer={drawer}
        floating={whatsappButton}
        editing={editingPreview}
        customHome={
          page === "home" ? customBlocks.map((b: any, i: number) => ({ id: b.id, node: customSections[i] })) : []
        }
        cartCount={cart.reduce((n, x) => n + x.qty, 0)}
        openCart={() => setOpen(true)}
        add={add}
      />
    );
  const ds = cfg.designSystem || {},
    dsc = ds.colors || {},
    dsl = ds.layout || {},
    dst = ds.typography || {},
    dscp = ds.components || {},
    dsr = ds.responsive || {},
    arch = cfg.storeArchitecture || ds.architecture || {};
  return (
    <main
      className={
        (proV2 ? "public-store store-pro-v2 store-pro-" + (pro.preset || "modern-glow") + " " : "public-store ") +
        "benchmark-runtime benchmark-niche-" +
        benchmark.id +
        " benchmark-header-mode-" +
        benchmark.header +
        " benchmark-hero-mode-" +
        benchmark.hero +
        " benchmark-catalog-mode-" +
        benchmark.catalog +
        " benchmark-footer-mode-" +
        benchmark.footer +
        " theme-" +
        store.template_id +
        " ai-layout-" +
        (dscp.hero || ds.heroLayout || "default") +
        " ai-card-" +
        (dscp.productCard || ds.productCard || "default") +
        " ai-spacing-" +
        (dsl.density || ds.spacing || "balanced") +
        " ai-style-" +
        String(ds.style || "default")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-") +
        " arch-header-" +
        (arch.header || "classic") +
        " arch-hero-" +
        (arch.hero || "split") +
        " arch-catalog-" +
        (arch.catalog || "grid") +
        " arch-footer-" +
        (arch.footer || "columns")
      }
      dir={
        cfg.textDirection === "auto" || !cfg.textDirection ? dst.direction || (rtl ? "rtl" : "ltr") : cfg.textDirection
      }
      style={
        {
          "--ps-primary": proV2 ? proDesign.colors?.primary || "#18181A" : cfg.primary || dsc.primary || "#111827",
          "--pro-glow-pink": proDesign.colors?.glowPink || "#EB67D0",
          "--pro-glow-green": proDesign.colors?.glowGreen || "#38C976",
          "--pro-radius": (proDesign.radius || 24) + "px",
          "--pro-container": (proDesign.containerWidth || 1240) + "px",
          "--ps-accent": cfg.accent || dsc.accent || "#22c55e",
          "--ps-on-primary": dsc.onPrimary || "#ffffff",
          "--ps-on-accent": dsc.onAccent || "#ffffff",
          "--ps-secondary": dsc.secondary || ds.secondary || "#f1f5f9",
          "--ps-surface": dsc.surface || ds.surface || "#fff",
          "--ps-store-bg": cfg.storeBackground || dsc.background || ds.surface || "var(--tpl-bg,#fff)",
          "--ps-text": dsc.text || ds.text || "#111827",
          "--ps-muted": dsc.muted || "#64748b",
          "--ps-border": dsc.border || "#e2e8f0",
          "--ps-header-bg": cfg.headerBackground || "var(--ps-surface)",
          "--ps-header-text": cfg.headerTextColor || "var(--ps-text)",
          "--ps-header-menu-bg": cfg.headerMenuBackground || "var(--ps-surface)",
          "--ps-header-menu-text": cfg.headerMenuTextColor || "var(--ps-text)",
          "--ps-header-cart": cfg.headerCartColor || "var(--ps-accent)",
          "--ps-radius": dsl.radius != null ? dsl.radius + "px" : ds.radius || "12px",
          "--ps-section-spacing": (dsl.sectionSpacing || 64) + "px",
          "--ps-container-width": (dsl.containerWidth || 1200) + "px",
          "--ps-motion-duration": (ds.motion?.duration || 240) + "ms",
          "--ps-button-min-height": (dsr.buttonMinHeight || 44) + "px",
          "--ps-input-min-height": (dsr.inputMinHeight || 44) + "px",
          "--ps-heading-font": `"${cfg.headingFont || dst.headingFont || "Cairo"}",sans-serif`,
          "--ps-body-font": `"${cfg.bodyFont || dst.bodyFont || "Tajawal"}",sans-serif`,
          "--ps-heading-size": (cfg.headingSize || 44) + "px",
          "--ps-heading-size-tablet": (cfg.headingSizeTablet || 36) + "px",
          "--ps-heading-size-mobile": (cfg.headingSizeMobile || 30) + "px",
          "--ps-heading-weight": cfg.headingWeight || 700,
          "--ps-body-line": cfg.bodyLineHeight || dst.lineHeight || 1.6,
        } as any
      }
    >
      {cfg.showAnnouncement !== false && (
        <div className="ps-announcement">{cfg.announcement || "🚚 Livraison partout au Maroc"}</div>
      )}
      <header
        className={
          proV2
            ? "pro-header pro-header-" + (pro.sections?.find((s: any) => s.type === "header")?.variant || "floating")
            : "ps-header benchmark-header benchmark-header-" + benchmark.header
        }
      >
        <a className={proV2 ? "pro-brand" : "ps-brand"} href={base}>
          {cfg.logo ? <img src={cfg.logo} alt={store.name} /> : store.name}
        </a>
        <button
          className={proV2 ? "pro-mobile-menu-toggle" : "ps-mobile-menu-toggle"}
          type="button"
          aria-label={rtl ? "القائمة" : "Menu"}
          aria-expanded={mobileMenu}
          aria-controls="ps-store-nav"
          onClick={() => setMobileMenu((v) => !v)}
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
        <nav id="ps-store-nav" className={(proV2 ? "pro-nav " : "") + (mobileMenu ? "ps-nav-open" : "")}>
          <a href={base} onClick={() => setMobileMenu(false)}>
            {txt.home}
          </a>
          <a href={base + "/shop"} onClick={() => setMobileMenu(false)}>
            {txt.shop}
          </a>
          <a href={base + "/delivery"} onClick={() => setMobileMenu(false)}>
            {txt.delivery}
          </a>
          <a href={base + "/contact"} onClick={() => setMobileMenu(false)}>
            {txt.contact}
          </a>
        </nav>
        <div className={proV2 ? "pro-header-actions" : ""}>
          {proV2 ? (
            <button
              className="pro-cart-button"
              onClick={() => {
                setMobileMenu(false);
                setOpen(true);
              }}
              aria-label={txt.cart}
            >
              <span className="pro-cart-icon">🛒</span>
              <span>{txt.cart}</span>
              <i>{cart.reduce((n, x) => n + x.qty, 0)}</i>
            </button>
          ) : (
            <button
              className="ps-cart-button"
              onClick={() => {
                setMobileMenu(false);
                setOpen(true);
              }}
            >
              <span>{txt.cart}</span> <i>{cart.reduce((n, x) => n + x.qty, 0)}</i>
            </button>
          )}
        </div>
      </header>
      {page === "home" ? (
        proV2 ? (
          <>
            {(Array.isArray(cfg.homeLayoutOrder) ? cfg.homeLayoutOrder : defaultHomeOrder).map((id: string) => {
              if (id === "native:hero")
                return (
                  <div key={id} className="pro-home-hero">
                    {nativeHero}
                  </div>
                );
              if (id === "native:products")
                return cfg.showProducts !== false ? (
                  <section key={id} className="ps-catalog pro-product-section">
                    <div className="ps-title">
                      <small>{rtl ? "مختاراتنا" : "SÉLECTION"}</small>
                      <h2>{cfg.collectionTitle || txt.products}</h2>
                      {cfg.collectionSubtitle && <p>{cfg.collectionSubtitle}</p>}
                      <a href={base + "/shop"}>{rtl ? "شوف الكل" : "Voir tout"} →</a>
                    </div>
                    {productCards(visible.slice(0, 8))}
                  </section>
                ) : null;
              if (id === "native:trust")
                return cfg.showTrust !== false ? (
                  <div key={id} className="pro-home-trust">
                    {nativeBenefits}
                  </div>
                ) : null;
              if (id === "native:faq")
                return cfg.showFaq !== false && Array.isArray(cfg.faq) ? (
                  <section key={id} className="ps-faq pro-home-faq">
                    <small>FAQ</small>
                    <h2>{txt.faq}</h2>
                    {cfg.faq.slice(0, 5).map((x: any, i: number) => (
                      <details key={i}>
                        <summary>{x.q}</summary>
                        <p>{x.a}</p>
                      </details>
                    ))}
                  </section>
                ) : null;
              return (
                <div key={id} className={"pro-custom-section pro-custom-" + id}>
                  {renderHomeSection(id)}
                </div>
              );
            })}
            {Array.isArray(cfg.categories) && cfg.categories.length > 0 && (
              <div className="ps-categories pro-categories">
                {cfg.categories.map((x: string) => (
                  <span key={x}>{x}</span>
                ))}
              </div>
            )}
            {proSections}
          </>
        ) : (
          <>{(Array.isArray(cfg.homeLayoutOrder) ? cfg.homeLayoutOrder : defaultHomeOrder).map(renderHomeSection)}</>
        )
      ) : (
        <>
          {body}
          {page === "contact"
            ? customSections.filter((b: any) => b.props?.className?.indexOf("contactForm") < 0)
            : customSections}
        </>
      )}
      {cfg.showFooter !== false && (
        <footer
          className={"ps-footer benchmark-footer benchmark-footer-" + benchmark.footer + (proV2 ? " pro-footer" : "")}
        >
          <div>
            <b>{store.name}</b>
            {cfg.footerContent?.about && <p>{cfg.footerContent.about}</p>}
            <small>
              © {new Date().getFullYear()} · {txt.cod}
            </small>
          </div>
          <nav>
            <a href={base + "/shop"}>{txt.shop}</a>
            <a href={base + "/delivery"}>{txt.delivery}</a>
            <a href={base + "/faq"}>{txt.faq}</a>
            <a href={base + "/privacy"}>{rtl ? "الخصوصية" : "Confidentialité"}</a>
            <a href={base + "/terms"}>{rtl ? "الشروط" : "Conditions"}</a>
            <a href={base + "/returns"}>{rtl ? "الإرجاع" : "Retours"}</a>
          </nav>
        </footer>
      )}
      {drawer}
      {whatsappButton}
    </main>
  );
}
